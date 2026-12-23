// Time recorded after the fact (timer, a past slot, the wrap-up). It lives in the week file as a log entry
// plus a pin that gives it its place on the day, and never reaches a calendar.
import { LOGGED_PREFIX } from './feed'
import type { LogEntry, Pin } from './types'

export const RECORDED_PREFIX = 'log:'

/** Time that stays in the app: recorded here or by an outside tool. Sync leaves it out of the calendar. */
export const isAppOnlyLog = (blockId: string) => blockId.startsWith(RECORDED_PREFIX) || blockId.startsWith(LOGGED_PREFIX)

export interface TimeRecord {
  start: string
  end: string
  category: string
  title: string
  taskIds: string[]
}

/** The running timer. `startedAt` is an instant (UTC), so a zone change while it runs costs nothing. */
export interface Timer {
  startedAt: string
  category: string
  title: string
  taskIds: string[]
}

export function recordLog(blockId: string, r: TimeRecord, note?: string): { entry: LogEntry; pin: Pin } {
  const minutes = Math.round((new Date(r.end).getTime() - new Date(r.start).getTime()) / 60_000)
  if (!(minutes >= 1)) throw new Error('Logged time needs an end at least a minute after its start.')
  if (minutes > 24 * 60) throw new Error('One entry can be a day long at most.')
  const { category, title, start, end, taskIds } = r
  return {
    entry: { blockId, date: start.slice(0, 10), category, title, start, plannedMin: minutes, actualMin: minutes, status: 'done', ...(note ? { note } : {}), taskIds },
    pin: { blockId, category, title, start, end, taskIds }
  }
}

/** The title of the block that checking a task off records. */
export const doneTitle = (title: string) => `✓ ${title.replace(/\*\*|`/g, '')}`

export interface CheckOff {
  day: string
  title: string
  taskIds?: string[]
}

/**
 * The day each finished task was done: its check-off block's (`logged`), else the day it was archived, which is
 * the latest it can have been; neither: unknown. Each block dates one task: by task id (`ids`: those the task may
 * have had), and by title only where the block's id is no finished task's and not in `listed` (the task list's),
 * as after a renamed heading.
 */
export function doneDays(tasks: { ids?: string[]; title?: string; archivedOn?: string }[], checkOffs: CheckOff[], listed: Set<string> = new Set()): { day?: string; logged: boolean }[] {
  const newest = [...checkOffs].sort((a, b) => b.day.localeCompare(a.day))
  const known = new Set([...listed, ...tasks.flatMap((t) => t.ids ?? [])])
  const found: (string | undefined)[] = tasks.map(() => undefined)
  // The newest block goes to the task archived last (not yet archived counts as last) that it can be.
  const latestFirst = tasks.map((_, i) => i).sort((a, b) => (tasks[b].archivedOn ?? '9999').localeCompare(tasks[a].archivedOn ?? '9999'))
  const give = (c: CheckOff, fits: (t: (typeof tasks)[number]) => boolean) => {
    const i = latestFirst.find((i) => found[i] === undefined && (!tasks[i].archivedOn || c.day <= tasks[i].archivedOn!) && fits(tasks[i]))
    if (i !== undefined) found[i] = c.day
  }
  for (const c of newest) give(c, (t) => !!t.ids?.some((id) => c.taskIds?.includes(id)))
  for (const c of newest) {
    if (!c.taskIds?.some((id) => known.has(id))) give(c, (t) => c.title === doneTitle(t.title ?? ''))
  }
  return tasks.map((t, i) => (found[i] ? { day: found[i], logged: true } : { day: t.archivedOn, logged: false }))
}
