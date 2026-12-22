import { BUNDLE_TAG_PREFIX } from '@shared/calendar-bundles'
import { calendarTarget, protectedCalendar } from '@shared/calendar-targets'
import type { EventRepeat } from '@shared/api'
import { isAppOnlyLog } from '@shared/record'
import type { Block, CalEvent, CalendarInfo, Preferences, SyncOp, Task } from '@shared/types'
import { addDays, fmtDuration, parseDate, startOfDay } from '@shared/time'

const SYNCED_KINDS = new Set(['proposed', 'topup', 'pinned'])
const same = (a: string, b: string) => new Date(a).getTime() === new Date(b).getTime()

export function blockDescription(block: Block, tasks: Map<string, Task>): string {
  const lines = block.chunks
    .map((c) => tasks.get(c.taskId))
    .filter((t): t is Task => Boolean(t))
    .map((t) => `• ${t.title.replace(/\*\*/g, '')}${block.chunks.find((c) => c.taskId === t.id)?.minutes ? ` (${fmtDuration(block.chunks.find((c) => c.taskId === t.id)!.minutes)})` : ''}`)
  return [...lines, '', 'Planned by AI Center'].join('\n').trim()
}

export { protectedCalendar }

const RRULES = { daily: 'FREQ=DAILY', weekdays: 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR', weekly: 'FREQ=WEEKLY', monthly: 'FREQ=MONTHLY' }

/** A repeat as an iCalendar rule (Google); the macOS helper builds the same from the name. */
export const rrule = (repeat: EventRepeat) => typeof repeat === 'string'
  ? `RRULE:${RRULES[repeat]}`
  : `RRULE:FREQ=${repeat.frequency.toUpperCase()};INTERVAL=${repeat.interval}`

/** Why a new event of the user's own can't be created, or null. */
export function newEventProblem(ev: { calendarId: string; title: string; start: string; end: string; repeat?: EventRepeat | string }, calendars: CalendarInfo[], prefs: Preferences): string | null {
  const cal = calendars.find((c) => c.id === ev.calendarId)
  if (!cal) return 'Pick a calendar.'
  if (protectedCalendar(cal.name, prefs.protectedCalendars)) return `"${cal.name}" is protected; the app never changes it.`
  if (!cal.writable) return `"${cal.name}" is read-only.`
  if (!ev.title.trim()) return 'The title can’t be empty.'
  if (!(new Date(ev.end).getTime() > new Date(ev.start).getTime())) return 'The end must be after the start.'
  if (ev.repeat && (typeof ev.repeat === 'string' ? !Object.hasOwn(RRULES, ev.repeat) : !ev.repeat || !['daily', 'weekly', 'monthly', 'yearly'].includes(ev.repeat.frequency) || !Number.isInteger(ev.repeat.interval) || ev.repeat.interval < 1 || ev.repeat.interval > 999)) return 'Unknown repeat.'
  // The first occurrence is the start date whatever the rule says, so it has to fit the rule.
  if (ev.repeat === 'weekdays' && [0, 6].includes(parseDate(ev.start).getDay())) return 'An event repeating on weekdays starts on a weekday.'
  return null
}

/** The calendar a block is written to, or why it can't be. */
function targetCalendar(b: Block, calendars: CalendarInfo[], prefs: Preferences): { calendar?: CalendarInfo; problem?: string } {
  const { calendar, reason } = calendarTarget(b.calendarName, calendars, prefs.protectedCalendars)
  if (calendar) return { calendar }
  if (reason === 'missing') return { problem: `Calendar "${b.calendarName}" not found for "${b.title}". Check the category's calendar name in preferences.` }
  if (reason === 'protected') return { problem: `"${b.title}" targets the protected calendar "${b.calendarName}". Pick another calendar for this area in Settings.` }
  return { problem: `Calendar "${b.calendarName}" is read-only.` }
}

/**
 * What writes one block to the calendar at once (a slot made by hand): `block` is undefined when it
 * was removed, `existing` is the planner event it has now. Only that block's own event is touched.
 */
export function blockOps(
  blockId: string,
  block: Block | undefined,
  existing: { eventId: string; calendarId: string } | undefined,
  calendars: CalendarInfo[],
  prefs: Preferences,
  tasks: Task[]
): { ops: SyncOp[]; problem?: string } {
  if (isAppOnlyLog(blockId)) return { ops: [] }
  const old = existing && calendars.find((c) => c.id === existing.calendarId)
  if (old && protectedCalendar(old.name, prefs.protectedCalendars)) return { ops: [], problem: `"${old.name}" is protected; the app never changes it.` }
  const removal = (): SyncOp => ({ op: 'delete', blockId, title: block?.title ?? '', start: block?.start ?? '', end: block?.end ?? '', calendarName: old?.name ?? '', calendarId: existing!.calendarId, eventId: existing!.eventId })
  if (!block || !SYNCED_KINDS.has(block.kind)) return { ops: existing ? [removal()] : [] }
  const { calendar, problem } = targetCalendar(block, calendars, prefs)
  if (!calendar) return { ops: [], problem }
  const base = { blockId, title: block.title, start: block.start, end: block.end, calendarName: calendar.name, calendarId: calendar.id, description: blockDescription(block, new Map(tasks.map((t) => [t.id, t]))) }
  if (!existing) return { ops: [{ op: 'create', ...base }] }
  if (existing.calendarId !== calendar.id) return { ops: [removal(), { op: 'create', ...base }] }
  return { ops: [{ op: 'update', ...base, eventId: existing.eventId }] }
}

/**
 * Diff between the planner's blocks and the planner-tagged events in Google Calendar,
 * from the start of today to `syncDays` ahead. Untagged events never appear here.
 * With `day` (YYYY-MM-DD) the window is that one local day, so only its blocks are
 * touched and leftover planner events on other days are left alone.
 */
export function buildSyncDiff(
  blocks: Block[],
  events: CalEvent[],
  calendars: CalendarInfo[],
  prefs: Preferences,
  tasks: Task[],
  now: Date,
  day?: string
): { ops: SyncOp[]; problems: string[] } {
  // parseDate, not new Date(day): a bare YYYY-MM-DD parses as UTC and would shift the window.
  const first = day ? parseDate(day) : startOfDay(now)
  const from = first.getTime()
  const to = addDays(first, day ? 1 : prefs.syncDays).getTime()
  const inWindow = (s: string) => {
    const t = new Date(s).getTime()
    return t >= from && t < to
  }
  const taskMap = new Map(tasks.map((t) => [t.id, t]))
  const problems: string[] = []
  const ops: SyncOp[] = []

  const desired = blocks.filter((b) => SYNCED_KINDS.has(b.kind) && !isAppOnlyLog(b.id) && inWindow(b.start))
  const existing = new Map(events.filter((e) => e.plannerBlockId && !e.plannerBlockId.startsWith(BUNDLE_TAG_PREFIX) && inWindow(e.start)).map((e) => [e.plannerBlockId!, e]))

  for (const b of desired) {
    const { calendar: cal, problem } = targetCalendar(b, calendars, prefs)
    if (!cal) {
      problems.push(problem!)
      continue
    }
    const description = blockDescription(b, taskMap)
    const ex = existing.get(b.id)
    existing.delete(b.id)
    const base = { blockId: b.id, title: b.title, start: b.start, end: b.end, calendarName: cal.name, calendarId: cal.id, description }
    if (!ex) {
      ops.push({ op: 'create', ...base })
    } else if (ex.calendarId !== cal.id) {
      ops.push({ op: 'delete', ...base, calendarId: ex.calendarId, calendarName: ex.calendarName, eventId: ex.id, start: ex.start, end: ex.end })
      ops.push({ op: 'create', ...base })
    } else if (!same(ex.start, b.start) || !same(ex.end, b.end) || ex.title !== b.title || (ex.description ?? '') !== description) {
      ops.push({ op: 'update', ...base, eventId: ex.id, previous: { start: ex.start, end: ex.end, title: ex.title } })
    }
  }

  // Leftover planner events: drop those not yet finished; leave the past alone.
  for (const ex of existing.values()) {
    if (new Date(ex.end).getTime() <= now.getTime()) continue
    ops.push({ op: 'delete', blockId: ex.plannerBlockId!, title: ex.title, start: ex.start, end: ex.end, calendarName: ex.calendarName, calendarId: ex.calendarId, eventId: ex.id })
  }
  return { ops, problems }
}
