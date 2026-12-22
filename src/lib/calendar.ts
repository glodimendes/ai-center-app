// Pure date maths behind the Calendar screen (tests import this, so no JSX and no store).
import { dueDay } from '@shared/deadline'
import { addDays, isoDate, parseDate, weekStart } from '@shared/time'
import type { Block, Task } from '@shared/types'

export type CalMode = 'day' | '3day' | 'week' | 'month' | 'agenda'

/** `hotkey` follows Google Calendar. */
export const MODES: { key: CalMode; label: string; hotkey: string }[] = [
  { key: 'day', label: 'Day', hotkey: 'd' },
  { key: '3day', label: '3 days', hotkey: 'x' },
  { key: 'week', label: 'Week', hotkey: 'w' },
  { key: 'month', label: 'Month', hotkey: 'm' },
  { key: 'agenda', label: 'Agenda', hotkey: 'a' }
]

export const AGENDA_DAYS = 14

const run = (from: Date, n: number) => Array.from({ length: n }, (_, i) => isoDate(addDays(from, i)))

/** The six Monday-first weeks that show the month of `date`. */
export function monthCells(date: string): string[] {
  const d = parseDate(date)
  return run(weekStart(new Date(d.getFullYear(), d.getMonth(), 1)), 42)
}

/** Every day on screen for a mode around `date`. */
export function rangeDays(mode: CalMode, date: string): string[] {
  const d = parseDate(date)
  if (mode === 'day') return [date]
  if (mode === '3day') return run(d, 3)
  if (mode === 'week') return run(weekStart(d), 7)
  if (mode === 'month') return monthCells(date)
  return run(d, AGENDA_DAYS)
}

const STEP: Record<Exclude<CalMode, 'month'>, number> = { day: 1, '3day': 3, week: 7, agenda: AGENDA_DAYS }

/** The date after ‹ (-1) or › (1). A month step keeps the day number where the month has it. */
export function shiftDate(mode: CalMode, date: string, dir: 1 | -1): string {
  const d = parseDate(date)
  if (mode !== 'month') return isoDate(addDays(d, dir * STEP[mode]))
  const first = new Date(d.getFullYear(), d.getMonth() + dir, 1)
  const last = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate()
  return isoDate(new Date(first.getFullYear(), first.getMonth(), Math.min(d.getDate(), last)))
}

export function rangeTitle(mode: CalMode, date: string, locale?: string): string {
  const d = parseDate(date)
  if (mode === 'day') return d.toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' })
  if (mode === 'month') return d.toLocaleDateString(locale, { month: 'long', year: 'numeric' })
  const days = rangeDays(mode, date)
  const a = parseDate(days[0])
  const b = parseDate(days[days.length - 1])
  if (a.getMonth() === b.getMonth()) return a.toLocaleDateString(locale, { month: 'long', year: 'numeric' })
  const short = (x: Date) => x.toLocaleDateString(locale, { month: 'short' })
  return a.getFullYear() === b.getFullYear() ? `${short(a)} – ${short(b)} ${b.getFullYear()}` : `${short(a)} ${a.getFullYear()} – ${short(b)} ${b.getFullYear()}`
}

/** The title where there is little room: the days themselves, short enough not to be cut off. */
export function shortRangeTitle(mode: CalMode, date: string, locale?: string): string {
  const d = parseDate(date)
  const day = (x: Date) => x.toLocaleDateString(locale, { day: 'numeric', month: 'short' })
  if (mode === 'day') return day(d)
  if (mode === 'month') return d.toLocaleDateString(locale, { month: 'short', year: 'numeric' })
  const days = rangeDays(mode, date)
  const a = parseDate(days[0])
  const b = parseDate(days[days.length - 1])
  // Across New Year a formatted range would spell out both years.
  return a.getFullYear() === b.getFullYear() ? new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' }).formatRange(a, b) : `${day(a)} – ${day(b)}`
}

/** Which days a planning request fills. */
export type PlanScope = 'day' | 'week' | 'next'

export function scopeDays(scope: PlanScope, day: string, now: Date): string[] {
  if (scope === 'day') return [day]
  return scope === 'week' ? run(weekStart(parseDate(day)), 7) : run(now, 7)
}

/** What a previewed plan adds in the scope: new blocks still ahead, and tasks put into your own events. */
export function newBlocks(proposed: Block[], current: Block[], scope: PlanScope, day: string, now: Date, named?: string[]): Block[] {
  const days = new Set(named ?? scopeDays(scope, day, now))
  const had = new Map(current.map((b) => [b.id, b]))
  return proposed.flatMap((b) => {
    if (!days.has(b.start.slice(0, 10)) || new Date(b.start).getTime() < now.getTime()) return []
    if (b.kind === 'proposed' || b.kind === 'topup') return [b]
    // A wish's own focus time is saved with the wish; it is drawn so it can be judged.
    if (b.kind === 'pinned') return had.has(b.id) ? [] : [b]
    if (b.kind !== 'container') return []
    const held = new Set(had.get(b.id)?.chunks.map((c) => c.taskId) ?? [])
    const added = b.chunks.filter((c) => c.minutes > 0 && !held.has(c.taskId))
    return added.length ? [{ ...b, chunks: added }] : []
  })
}

/** Open tasks with a deadline, under the last day here on which each can still be done. */
export function dueFlags(tasks: Task[], days: string[]): Map<string, Task[]> {
  const shown = new Set(days)
  const out = new Map<string, Task[]>()
  for (const t of tasks) {
    if (t.done || !t.due) continue
    const day = dueDay(t)
    if (shown.has(day)) out.set(day, [...(out.get(day) ?? []), t])
  }
  return out
}
