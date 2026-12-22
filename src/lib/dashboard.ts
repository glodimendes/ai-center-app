// What a project dashboard shows, from the tasks already loaded. Read-only.
import { dueEndMs } from '@shared/deadline'
import type { AppState } from '@shared/api'
import { slugOf, type ProjectDashboard } from '@shared/dashboard'
import { isoDate } from '@shared/time'
import type { Task, WeekData } from '@shared/types'
import { SORTS } from './taskSort'

type Scope = Pick<ProjectDashboard, 'headings' | 'area'>

/** A project's tasks, done ones too: under one of its headings, and in its area when the spec names one. */
function allTasks(tasks: Task[], project: Scope): Task[] {
  return tasks.filter((t) => (!project.area || t.category === project.area) && t.section.some((h) => project.headings.includes(slugOf(h))))
}

export const projectTasks = (tasks: Task[], project: Scope) => allTasks(tasks, project).filter((t) => !t.done)

/** Minutes logged on the project's tasks in the weekly files. A block shared with other work counts whole. */
export function loggedMinutes(weeks: Record<string, WeekData>, tasks: Task[], project: Scope): number {
  const ids = new Set(allTasks(tasks, project).map((t) => t.id))
  return Object.values(weeks)
    .flatMap((w) => w.log)
    .filter((l) => l.status !== 'skipped' && l.taskIds?.some((id) => ids.has(id)))
    .reduce((sum, l) => sum + l.actualMin, 0)
}

/** Open tasks with nothing open below them and not postponed, most pressing first. */
export function nextActions(state: AppState, project: Scope, now = new Date()): Task[] {
  const tasks = projectTasks(state.vault.tasks, project)
  const parents = new Set(tasks.map((t) => t.parentId))
  const today = isoDate(now)
  return tasks.filter((t) => !parents.has(t.id) && !(t.postponed && t.postponed > today)).sort(SORTS.find((s) => s.key === 'priority')!.cmp(state))
}

/** Open tasks with a date of their own (subtasks don't repeat their parent's), soonest first. */
export function deadlines(tasks: Task[], project: Scope): Task[] {
  return projectTasks(tasks, project)
    .filter((t) => t.due && !t.dueFromParent)
    .sort((a, b) => dueEndMs(a) - dueEndMs(b))
}
