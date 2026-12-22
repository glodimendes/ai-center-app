// What a project dashboard shows, from the tasks already loaded. Read-only.
import { dueEndMs } from '@shared/deadline'
import type { AppState } from '@shared/api'
import type { DashboardSpec } from '@shared/dashboard'
import { isoDate } from '@shared/time'
import type { Task } from '@shared/types'
import { SORTS } from './taskSort'

const heading = (text: string) => text.replace(/\*\*|`/g, '').trim().toLowerCase()

/** A project's open tasks: in its area and under a heading named like the project. */
export function projectTasks(tasks: Task[], spec: DashboardSpec): Task[] {
  const name = heading(spec.label)
  return tasks.filter((t) => !t.done && t.category === spec.area && t.section.some((h) => heading(h) === name))
}

/** Open tasks with nothing open below them and not postponed, most pressing first. */
export function nextActions(state: AppState, spec: DashboardSpec, now = new Date()): Task[] {
  const tasks = projectTasks(state.vault.tasks, spec)
  const parents = new Set(tasks.map((t) => t.parentId))
  const today = isoDate(now)
  return tasks.filter((t) => !parents.has(t.id) && !(t.postponed && t.postponed > today)).sort(SORTS.find((s) => s.key === 'priority')!.cmp(state))
}

/** Open tasks with a date of their own (subtasks don't repeat their parent's), soonest first. */
export function deadlines(tasks: Task[], spec: DashboardSpec): Task[] {
  return projectTasks(tasks, spec)
    .filter((t) => t.due && !t.dueFromParent)
    .sort((a, b) => dueEndMs(a) - dueEndMs(b))
}
