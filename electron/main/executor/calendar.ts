import { appendFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { BUNDLE_TAG_PREFIX, type BundleEvent, type CalendarBundle, type CalendarChange, type ReviewedChange } from '@shared/calendar-bundles'
import type { CalendarInfo } from '@shared/types'
import { Approval, payloadHash } from './approvals'
import { protectedCalendar } from '../calendar/sync'

const validInstant = (value: unknown): value is string =>
  typeof value === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d(?::\d\d)?(?:Z|[+-]\d\d:\d\d)$/.test(value) && Number.isFinite(Date.parse(value))

const validDate = (value: unknown): value is string =>
  typeof value === 'string' && /^\d{4}-\d\d-\d\d$/.test(value) && Number.isFinite(Date.parse(value)) &&
  new Date(value + 'T00:00:00Z').toISOString().slice(0, 10) === value

export function parseChanges(input: unknown): CalendarChange[] {
  if (!Array.isArray(input) || input.length < 1 || input.length > 10) throw new Error('Provide one to ten changes.')
  const targets = new Set<string>()
  return input.map((item: unknown) => {
    const { action, calendarId, eventId, title, start, end } = (item ?? {}) as Record<string, unknown>
    if (typeof calendarId !== 'string' || !calendarId || calendarId.length > 1024) throw new Error('Provide a calendar id.')
    if (action !== 'create' && action !== 'move' && action !== 'delete') throw new Error('Unknown calendar action.')
    if (action !== 'delete' && !(
      (validInstant(start) && validInstant(end) && Date.parse(start) < Date.parse(end)) ||
      (validDate(start) && validDate(end) && start < end)
    )) {
      throw new Error('Provide a start and later end as dates or timestamps with explicit offsets.')
    }
    if (action === 'create') {
      if (typeof title !== 'string' || !title.trim() || title.length > 500) throw new Error('Provide a title of at most 500 characters.')
      return { action, calendarId, title, start: start as string, end: end as string }
    }
    if (typeof eventId !== 'string' || !eventId || eventId.length > 1024) throw new Error('Provide an event id.')
    const key = JSON.stringify([calendarId, eventId])
    if (targets.has(key)) throw new Error('An event can appear only once in a bundle.')
    targets.add(key)
    return action === 'delete' ? { action, calendarId, eventId } : { action, calendarId, eventId, start: start as string, end: end as string }
  })
}

interface BundleCalendar {
  calendars(): Promise<CalendarInfo[]>
  bundleEvent(calendarId: string, eventId: string): Promise<BundleEvent>
  applyBundleChange(review: ReviewedChange, tag: string): Promise<void>
}

export class CalendarExecutor {
  private pending = new Map<string, { scope: string; bundle: CalendarBundle; hash: string; approval?: { ticket: string; grant: Approval } }>()

  constructor(private google: BundleCalendar, private scope: () => string | undefined, private protectedNames: () => string[], private auditFile: string) {}

  private writable(calendars: CalendarInfo[], id: string) {
    const cal = calendars.find((c) => c.id === id)
    if (!cal?.writable) throw new Error('The target calendar is missing or read-only.')
    if (protectedCalendar(cal.name, this.protectedNames())) throw new Error('The target calendar is protected.')
    return cal
  }

  async propose(input: unknown, source?: 'Chat') {
    const scope = this.scope()
    if (!scope) throw new Error('Connect Google and select Google Calendar first.')
    const changes = parseChanges(input)
    const calendars = await this.google.calendars()
    const reviewed: ReviewedChange[] = []
    for (const change of changes) {
      if (scope !== this.scope()) throw new Error('The calendar connection changed.')
      const cal = this.writable(calendars, change.calendarId)
      const before = change.action === 'create' ? undefined : await this.google.bundleEvent(change.calendarId, change.eventId)
      if (change.action === 'move' && before?.allDay !== validDate(change.start)) throw new Error('Keep the event timed or all-day when moving it.')
      reviewed.push({ change, calendar: cal.name, before })
    }
    if (scope !== this.scope()) throw new Error('The calendar connection changed.')
    const id = randomUUID()
    const bundle = { id, ...(source ? { source } : {}), createdAt: new Date().toISOString(), changes: reviewed }
    this.pending.set(id, { scope, bundle, hash: payloadHash(bundle) })
    return { id }
  }

  list() {
    return [...this.pending.values()].filter(({ scope }) => scope === this.scope()).map(({ bundle }) => structuredClone(bundle))
  }

  reject(id: string) {
    if (this.pending.get(id)?.scope === this.scope()) this.pending.delete(id)
  }

  approve(shown: CalendarBundle) {
    const pending = this.pending.get(shown?.id)
    if (!pending || pending.scope !== this.scope()) {
      throw new Error('This bundle changed or is no longer available.')
    }
    const original = pending.bundle
    let next = 0
    const valid = Array.isArray(shown.changes) && shown.changes.length > 0 && shown.changes.every((change) => {
      while (next < original.changes.length && payloadHash(original.changes[next]) !== payloadHash(change)) next++
      if (next === original.changes.length) return false
      next++
      return true
    })
    if (!valid || payloadHash({ ...shown, changes: original.changes }) !== pending.hash) {
      throw new Error('This bundle changed or is no longer available.')
    }
    const ticket = randomUUID()
    pending.approval = { ticket, grant: new Approval(shown) }
    return ticket
  }

  async execute(shown: CalendarBundle, ticket: string) {
    const pending = this.pending.get(shown?.id)
    if (!pending || pending.scope !== this.scope() || !pending.approval ||
      pending.approval.ticket !== ticket || !pending.approval.grant.consume(shown)) {
      throw new Error('This bundle changed or is no longer available. Review it again.')
    }
    this.pending.delete(shown.id)
    let applied = 0
    for (const [index, review] of shown.changes.entries()) {
      const audit = (outcome: string) => appendFileSync(this.auditFile, JSON.stringify({
        at: new Date().toISOString(), bundle: shown.id, index, action: review.change.action, outcome
      }) + '\n', { mode: 0o600 })
      try {
        if (pending.scope !== this.scope()) throw new Error('The calendar connection changed.')
        const cal = this.writable(await this.google.calendars(), review.change.calendarId)
        if (cal.name !== review.calendar || pending.scope !== this.scope()) throw new Error('The target calendar changed.')
        audit('attempted')
        await this.google.applyBundleChange(review, BUNDLE_TAG_PREFIX + shown.id + ':' + index)
      } catch (error) {
        try { audit('failed or unconfirmed') } catch { return { applied, error: 'Could not write the audit record. Check Google Calendar for this change.' } }
        return { applied, error: (error as Error).message }
      }
      applied++
      try { audit('confirmed') } catch { return { applied, error: 'Google confirmed the change, but the audit record could not be written.' } }
    }
    return { applied }
  }
}
