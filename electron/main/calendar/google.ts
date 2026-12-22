import { BUNDLE_TAG_PREFIX, type ReviewedChange } from '@shared/calendar-bundles'
import { google, type calendar_v3 } from 'googleapis'
import type { GmailAuth } from '../mail/gmail-auth'
import type { CalEvent, CalendarInfo } from '@shared/types'
import type { CalendarProvider, EventInput, UserEventChange } from './provider'
import { rrule } from './sync'

export const PLANNER_TAG = 'aiCenterPlanner'
export const TIME_ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone

const when = (s: string, allDay?: boolean) => (allDay ? { date: s.slice(0, 10) } : { dateTime: s, timeZone: TIME_ZONE })

export class GoogleCalendar implements CalendarProvider {
  readonly kind = 'google' as const

  constructor(private auth: GmailAuth) {}

  get configured() { return this.auth.configured }
  get connected() { return this.auth.connected }
  connect() { return this.auth.connect() }
  disconnect() { return this.auth.disconnect() }

  private async need() {
    const account = this.auth.account
    const client = new google.auth.OAuth2()
    client.setCredentials({ access_token: await this.auth.accessToken() })
    if (account !== this.auth.account) throw new Error('The Google account changed.')
    return google.calendar({ version: 'v3', auth: client, timeout: 20_000, retry: false })
  }

  async calendars(): Promise<CalendarInfo[]> {
    const res = await (await this.need()).calendarList.list({ maxResults: 250 })
    return (res.data.items ?? []).map((c) => ({
      id: c.id!,
      name: c.summaryOverride ?? c.summary ?? c.id!,
      color: c.backgroundColor ?? '#94a3b8',
      writable: c.accessRole === 'owner' || c.accessRole === 'writer',
      primary: c.primary ?? false,
      source: c.accessRole === 'owner' ? 'My calendars' : 'Other calendars',
      unticked: !c.selected && !c.primary
    }))
  }

  async events(calendars: CalendarInfo[], timeMin: Date, timeMax: Date): Promise<CalEvent[]> {
    const api = await this.need()
    const lists = await Promise.all(
      calendars.map(async (cal) => {
        const items: calendar_v3.Schema$Event[] = []
        let pageToken: string | undefined
        do {
          const res = await api.events.list({
            calendarId: cal.id,
            timeMin: timeMin.toISOString(),
            timeMax: timeMax.toISOString(),
            singleEvents: true,
            orderBy: 'startTime',
            maxResults: 2500,
            pageToken
          })
          items.push(...(res.data.items ?? []))
          pageToken = res.data.nextPageToken ?? undefined
        } while (pageToken)
        return items
          .filter((e) => e.status !== 'cancelled' && (e.start?.dateTime || e.start?.date))
          .map((e): CalEvent => {
            const tag = e.extendedProperties?.private?.[PLANNER_TAG]
            const calendarBundleEvent = tag?.startsWith(BUNDLE_TAG_PREFIX)
            return {
              id: e.id!,
              calendarId: cal.id,
              calendarName: cal.name,
              title: e.summary ?? '(no title)',
              start: e.start!.dateTime ?? `${e.start!.date}T00:00:00`,
              end: e.end?.dateTime ?? `${e.end?.date ?? e.start!.date}T00:00:00`,
              allDay: !e.start!.dateTime,
              description: e.description ?? undefined,
              plannerBlockId: calendarBundleEvent ? undefined : tag,
              calendarBundleEvent,
              free: e.transparency === 'transparent'
            }
          })
      })
    )
    return lists.flat()
  }

  async insert(calendarId: string, blockId: string, ev: { title: string; start: string; end: string; description?: string }) {
    const res = await (await this.need()).events.insert({
      calendarId,
      requestBody: {
        summary: ev.title,
        description: ev.description,
        start: { dateTime: ev.start, timeZone: TIME_ZONE },
        end: { dateTime: ev.end, timeZone: TIME_ZONE },
        extendedProperties: { private: { [PLANNER_TAG]: blockId } }
      }
    })
    return res.data.id ?? undefined
  }

  /** Only events carrying the planner tag may be changed. */
  private async assertOwned(calendarId: string, eventId: string) {
    const res = await (await this.need()).events.get({ calendarId, eventId })
    if (!res.data.extendedProperties?.private?.[PLANNER_TAG]) throw new Error(`Refusing to modify "${res.data.summary}": not created by the planner.`)
  }

  async patch(calendarId: string, eventId: string, ev: { title: string; start: string; end: string; description?: string }) {
    await this.assertOwned(calendarId, eventId)
    await (await this.need()).events.patch({
      calendarId,
      eventId,
      requestBody: {
        summary: ev.title,
        description: ev.description,
        start: { dateTime: ev.start, timeZone: TIME_ZONE },
        end: { dateTime: ev.end, timeZone: TIME_ZONE }
      }
    })
  }

  async remove(calendarId: string, eventId: string) {
    await this.assertOwned(calendarId, eventId)
    await (await this.need()).events.delete({ calendarId, eventId })
  }

  private async assertNotPlanner(calendarId: string, eventId: string) {
    const res = await (await this.need()).events.get({ calendarId, eventId })
    if (res.data.extendedProperties?.private?.[PLANNER_TAG]) throw new Error('Planner events are changed through their block, not here.')
  }

  async bundleEvent(calendarId: string, eventId: string) {
    const { data } = await (await this.need()).events.get({ calendarId, eventId }, { timeout: 15_000, retry: false })
    const start = data.start?.dateTime ?? data.start?.date
    const end = data.end?.dateTime ?? data.end?.date
    if (!data.extendedProperties?.private?.[PLANNER_TAG] || data.recurrence?.length || data.status === 'cancelled' || !data.etag || !start || !end) {
      throw new Error('Choose a planner-tagged event or one occurrence, with a start and end.')
    }
    return { title: data.summary ?? '(no title)', start, end, etag: data.etag, allDay: !data.start?.dateTime }
  }

  async applyBundleChange({ change, before }: ReviewedChange, tag: string) {
    const api = await this.need()
    const { calendarId } = change
    const options = { timeout: 20_000, retry: false }
    if (change.action === 'create') {
      const result = await api.events.insert({
        calendarId,
        requestBody: {
          summary: change.title, start: when(change.start, change.start.length === 10), end: when(change.end, change.end.length === 10),
          extendedProperties: { private: { [PLANNER_TAG]: tag } }
        }
      }, options)
      if (!result.data.id) throw new Error('Google did not confirm the event creation.')
      return
    }
    if (!before?.etag) throw new Error('Review this event first.')
    const current = await this.bundleEvent(calendarId, change.eventId)
    if (current.etag !== before.etag) throw new Error('The event changed since review.')
    const conditional = { ...options, headers: { 'If-Match': before.etag } }
    const target = { calendarId, eventId: change.eventId }
    if (change.action === 'delete') await api.events.delete(target, conditional)
    else await api.events.patch({ ...target, requestBody: { start: when(change.start, change.start.length === 10), end: when(change.end, change.end.length === 10) } }, conditional)
  }

  async userInsert(calendarId: string, ev: EventInput) {
    const res = await (await this.need()).events.insert({ calendarId, requestBody: { summary: ev.title, description: ev.description, start: when(ev.start, ev.allDay), end: when(ev.end, ev.allDay), ...(ev.repeat ? { recurrence: [rrule(ev.repeat)] } : {}) } })
    return res.data.id ?? undefined
  }

  async userUpdate(calendarId: string, eventId: string, change: UserEventChange) {
    await this.assertNotPlanner(calendarId, eventId)
    await (await this.need()).events.patch({
      calendarId,
      eventId,
      requestBody: {
        ...(change.title !== undefined ? { summary: change.title } : {}),
        ...(change.description !== undefined ? { description: change.description } : {}),
        ...(change.start ? { start: when(change.start, change.allDay) } : {}),
        ...(change.end ? { end: when(change.end, change.allDay) } : {})
      }
    })
    return eventId
  }

  async userRemove(calendarId: string, eventId: string) {
    await this.assertNotPlanner(calendarId, eventId)
    await (await this.need()).events.delete({ calendarId, eventId })
  }
}
