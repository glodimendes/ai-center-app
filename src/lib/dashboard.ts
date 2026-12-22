// What a project dashboard shows, from the tasks already loaded. Read-only.
import { dueEndMs } from '@shared/deadline'
import type { AppState } from '@shared/api'
import { inProject, slugOf, type ProjectDashboard } from '@shared/dashboard'
import type { Proposal } from '@shared/feed'
import { addDays, isoDate, weekStart } from '@shared/time'
import type { Section, Task, WeekData } from '@shared/types'
import { SORTS } from './taskSort'

type Scope = Pick<ProjectDashboard, 'headings' | 'area'>

const allTasks = (tasks: Task[], project: Scope) => tasks.filter((t) => inProject(t, project))

export const projectTasks = (tasks: Task[], project: Scope) => allTasks(tasks, project).filter((t) => !t.done)

type Archived = ProjectDashboard['archived']

/** Checked and all tasks of the project, archived ones included; canceled tasks count in neither. */
export function progress(tasks: Task[], project: Scope, archived: Archived): { done: number; total: number } {
  const all = [...allTasks(tasks, project), ...(archived ?? [])].filter((t) => t.status !== 'canceled')
  return { done: all.filter((t) => t.status === 'done').length, total: all.length }
}

/**
 * Minutes logged on the project's tasks in this week and the 4 before it, newest first, by each week's Monday.
 * A block shared with other work counts whole.
 */
export function weeklyMinutes(weeks: Record<string, WeekData>, tasks: Task[], project: Scope, timeIds: string[], now = new Date()): { monday: string; minutes: number }[] {
  const ids = new Set([...allTasks(tasks, project).map((t) => t.id), ...timeIds])
  const out = [0, 1, 2, 3, 4].map((n) => ({ monday: isoDate(addDays(weekStart(now), -7 * n)), minutes: 0 }))
  for (const l of Object.values(weeks).flatMap((w) => w.log)) {
    if (l.status === 'skipped' || !l.taskIds?.some((id) => ids.has(id))) continue
    const monday = isoDate(weekStart(new Date(l.start)))
    const week = out.find((w) => w.monday === monday)
    if (week) week.minutes += l.actualMin
  }
  return out
}

/** Pending proposals for the project: suggested for one of its headings, or sent under its name. */
export function projectProposals(proposals: Proposal[], sections: Section[], project: Scope & Pick<ProjectDashboard, 'id'>): Proposal[] {
  return proposals.filter((p) => {
    if (slugOf(p.source) === slugOf(project.id)) return true
    if (!p.heading) return false
    // The section the heading names, as written first (what Accept preselects), then compared like project names (bold and
    // punctuation don't count); a heading that isn't in the task file yet is read as written.
    const literal = p.heading.trim().toLowerCase()
    const want = p.heading.split('›').map(slugOf)
    const section =
      sections.find((s) => s.path.join(' › ').toLowerCase() === literal) ??
      sections.find((s) => s.path.at(-1)!.toLowerCase() === literal) ??
      sections.find((s) => s.path.map(slugOf).join('›') === want.join('›')) ??
      (want.length === 1 ? sections.find((s) => slugOf(s.path.at(-1)!) === want[0]) : undefined)
    return section ? inProject({ section: section.path, category: section.category }, project) : !project.area && want.some((h) => project.headings.includes(h))
  })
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
