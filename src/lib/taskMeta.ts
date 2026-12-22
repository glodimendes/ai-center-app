// The one piece of metadata a task row shows, and the Alerts summary (pure: tests import this).
import { dueDay, endClock, isOverdue } from '@shared/deadline'
import { isoDate } from '@shared/time'
import { formatDuration, shortDay } from '@shared/tokens'
import type { Task } from '@shared/types'

export interface RowMeta {
  text: string
  tone?: 'danger' | 'warn'
}

/** The deadline first, then when it is put off to or planned, the habit's count, and last the estimate. */
export function rowMeta(task: Task, now: Date, { plannedStart, atRisk, habitDone = 0 }: { plannedStart?: string; atRisk?: boolean; habitDone?: number } = {}): RowMeta | undefined {
  if (task.done) return undefined
  if (task.due) {
    const day = shortDay(dueDay(task), now)
    if (isOverdue(task, now.getTime())) return { text: `Overdue · ${day}`, tone: 'danger' }
    return { text: `Due ${day} ${endClock(task)}`.trim(), ...(atRisk ? { tone: 'warn' as const } : {}) }
  }
  if (task.postponed && task.postponed > isoDate(now)) return { text: `From ${shortDay(task.postponed, now)}` }
  if (plannedStart) return { text: `${shortDay(plannedStart.slice(0, 10), now)} ${plannedStart.slice(11, 16)}` }
  if (task.perWeek) return { text: `${habitDone}/${task.perWeek} this week` }
  return task.estimateMin ? { text: `~${formatDuration(task.estimateMin)}` } : undefined
}

export interface Renamed { id: string; file: string; line: number; title: string }

/** A selection drops the rename record, since another task may hold the old id by now. Only a click on the renamed row itself, at `line`, keeps it. */
export const selection = (taskId: string | null, renamed: Renamed | null, line?: number) =>
  ({ taskId, renamed: renamed && renamed.id === taskId && renamed.line === line ? renamed : null })

/** The task the detail pane shows. A rename made here is followed by its line; it comes before the id, which a same-titled sibling may have taken over. */
export function followSelection(tasks: Task[], taskId: string | null, renamed: Renamed | null): Task | undefined {
  if (!taskId) return undefined
  const next = renamed?.id === taskId ? tasks.find((t) => t.file === renamed.file && t.line === renamed.line && t.title === renamed.title) : undefined
  return next ?? tasks.find((t) => t.id === taskId)
}

const ALERT_NAMES = { overdue: 'overdue', risk: 'at risk', stale: 'stale', unscheduled: "don't fit", budget: 'budget', conflict: 'calendar conflict', training: 'other' }

/** "4 overdue · 3 stale", in the order the groups are listed. */
export function alertSummary(groups: (keyof typeof ALERT_NAMES)[]): string {
  return (Object.keys(ALERT_NAMES) as (keyof typeof ALERT_NAMES)[])
    .flatMap((key) => {
      const n = groups.filter((g) => g === key).length
      return n ? [`${n} ${ALERT_NAMES[key]}`] : []
    })
    .join(' · ')
}
