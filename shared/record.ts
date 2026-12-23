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

/**
 * The day each finished task was done: its check-off block's (`logged`), else the day it was archived, which is
 * the latest it can have been; neither: unknown. Each block dates one task.
 */
export function doneDays(tasks: { title?: string; archivedOn?: string }[], checkOffs: { day: string; title: string }[]): { day?: string; logged: boolean }[] {
  const left = [...checkOffs].sort((a, b) => b.day.localeCompare(a.day))
  return tasks.map((t) => {
    const at = left.findIndex((c) => c.title === doneTitle(t.title ?? '') && (!t.archivedOn || c.day <= t.archivedOn))
    return at < 0 ? { day: t.archivedOn, logged: false } : { day: left.splice(at, 1)[0].day, logged: true }
  })
}
