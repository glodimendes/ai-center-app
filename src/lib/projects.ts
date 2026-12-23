// What the Projects view shows: the sidebar's order and the numbers behind the four charts. All read-only.
import { inProject, type ProjectDashboard, type ProjectHistory } from '@shared/dashboard'
import type { AppState } from '@shared/api'
import { dueDay, isOverdue } from '@shared/deadline'
import { doneDays, isAppOnlyLog, type CheckOff } from '@shared/record'
import { addDays, isoDate, isoWeek, parseDate, startOfDay, weekStart } from '@shared/time'
import type { Task, WeekData } from '@shared/types'
import { deadlines, projectTasks } from './dashboard'

type Listed = Pick<ProjectDashboard, 'id' | 'label' | 'status'>

/**
 * The sidebar's order: pinned first, then active, then paused, each A–Z. Done and archived projects go to their own
 * group, pinned or not. A pin of a project that is gone does nothing.
 */
export function groupProjects<T extends Listed>(projects: T[], pins: string[] = []): { listed: T[]; archived: T[] } {
  const byName = (a: T, b: T) => a.label.localeCompare(b.label) || a.id.localeCompare(b.id)
  const closed = (p: T) => p.status === 'done' || p.status === 'archived'
  const rank = (p: T) => (pins.includes(p.id) ? 0 : p.status === 'paused' ? 2 : 1)
  return {
    listed: projects.filter((p) => !closed(p)).sort((a, b) => rank(a) - rank(b) || byName(a, b)),
    archived: projects.filter(closed).sort(byName)
  }
}

export const togglePin = (pins: string[] = [], id: string) => (pins.includes(id) ? pins.filter((p) => p !== id) : [...pins, id])

/** The area a project's dot takes: the spec's, else that of its first heading in the task list. */
export function projectArea(state: AppState, project: ProjectDashboard): string | undefined {
  return project.area ?? state.vault.sections.find((s) => inProject({ section: s.path, category: s.category }, project))?.category
}

export type Unit = 'tasks' | 'hours'

export interface BurnUp {
  /** One value per week end, then now. */
  scope: number[]
  done: number[]
  /** The first point with any task; -1 without one. */
  first: number
  /** The first point whose total is known (before it, only finished tasks are). */
  known: number
  state: 'empty' | 'finished' | 'short' | 'unestimated' | 'idle' | 'forecast'
  /** Weeks that have tasks. */
  history: number
  /** Per week, over the last `weeks` weeks. */
  pace?: number
  weeks?: number
  /** Weeks from now until done, and that day. */
  left?: number
  finish?: string
  /** The day it is compared with, and how many days after it the finish lands (negative: before). */
  deadline?: { day: string; label: string }
  late?: number
}

/** Done against total over time, and a forecast at the pace of the last four weeks. Needs three weeks of tasks. */
export function burnUp(history: ProjectHistory, unit: Unit, deadline: { day: string; label: string } | undefined, now = new Date()): BurnUp {
  const value = (tasks: number, min: number) => (unit === 'hours' ? min / 60 : tasks)
  const { points } = history
  const scope = points.map((p) => value(p.total, p.totalMin))
  const done = points.map((p) => value(p.done, p.doneMin))
  // Whether there are tasks, and for how long, is counted in tasks: estimated hours can be zero with tasks there.
  const first = points.findIndex((p) => p.total > 0)
  const weeksWithTasks = points.filter((p) => p.total > 0).length
  const n = points.length - 1
  const base = { scope, done, first, known: points.findIndex((p) => !p.recorded), history: weeksWithTasks }
  if (!points[n].total) return { ...base, state: 'empty' }
  if (points[n].done >= points[n].total) return { ...base, state: 'finished' }
  if (weeksWithTasks < 3) return { ...base, state: 'short' }
  if (done[n] >= scope[n]) return { ...base, state: 'unestimated' }
  const weeks = Math.min(4, weeksWithTasks - 1, n)
  // Finished tasks without a date are missing from recorded weeks; they are not progress made since.
  const undated = points[n - weeks].recorded ? value(points[n].undated ?? 0, points[n].undatedMin ?? 0) : 0
  const pace = (done[n] - done[n - weeks] - undated) / weeks
  if (pace <= 0) return { ...base, state: 'idle', weeks }
  const left = (scope[n] - done[n]) / pace
  const finish = addDays(startOfDay(now), Math.ceil(left * 7))
  const late = deadline && Math.round((finish.getTime() - parseDate(deadline.day).getTime()) / 86_400_000)
  return { ...base, state: 'forecast', pace, weeks, left, finish: isoDate(finish), ...(deadline ? { deadline, late } : {}) }
}

/** The hub's own deadline, else the latest due date among the open tasks. */
export function compareWith(tasks: Task[], project: ProjectDashboard): { day: string; label: string } | undefined {
  if (project.deadline) return { day: project.deadline, label: 'the project’s due date' }
  const last = deadlines(tasks, project).at(-1)
  return last && { day: dueDay(last), label: last.title }
}

export interface RunwayRow {
  id: string
  title: string
  day: string
  /** Days from today; negative: overdue. */
  days: number
  overdue: boolean
  /** Estimated minutes still open on it, its open subtasks included; null without an estimate. */
  minutes: number | null
}

/** One row per open task with a date of its own, soonest first, and the estimated work left on all of them. */
export function runway(tasks: Task[], project: ProjectDashboard, now = new Date()): { rows: RunwayRow[]; overdue: number; minutes: number } {
  const open = projectTasks(tasks, project)
  const byId = new Map(open.map((t) => [t.id, t]))
  // The tasks whose estimates make up what is left of one: its estimated parts, else itself.
  const parts = (t: Task): Task[] => {
    const below = t.childIds.flatMap((id) => (byId.has(id) ? parts(byId.get(id)!) : []))
    return below.length ? below : t.estimateMin !== undefined ? [t] : []
  }
  const sum = (list: Task[]) => list.reduce((n, t) => n + t.estimateMin!, 0)
  const today = startOfDay(now).getTime()
  const counted = new Set<Task>()
  const rows = deadlines(tasks, project).map((t) => {
    const own = parts(t)
    own.forEach((p) => counted.add(p))
    const day = dueDay(t)
    return { id: t.id, title: t.title, day, days: Math.round((parseDate(day).getTime() - today) / 86_400_000), overdue: isOverdue(t, now.getTime()), minutes: own.length ? sum(own) : null }
  })
  return { rows, overdue: rows.filter((r) => r.overdue).length, minutes: sum([...counted]) }
}

const projectIds = (tasks: Task[], project: ProjectDashboard) => new Set([...tasks.filter((t) => inProject(t, project)).map((t) => t.id), ...project.timeIds])

export interface PlannedWeek {
  week: string
  monday: string
  planned: number
  logged: number
}

const minutesBetween = (start: string, end: string) => Math.round((new Date(end).getTime() - new Date(start).getTime()) / 60_000)
// A block the app makes when a task is checked off records the work; it was never planned.
const planned = (blockId: string) => !isAppOnlyLog(blockId) && !blockId.startsWith('done:')

/**
 * Planned and logged minutes on the project's tasks per week, oldest first, this week last. Planned: the user's time
 * blocks, the planned length of logged blocks and the current plan's blocks, each block once. A block shared with
 * other work counts whole.
 */
export function plannedLogged(state: Pick<AppState, 'vault' | 'plan'>, project: ProjectDashboard, weeks = 8, now = new Date()): PlannedWeek[] {
  const ids = projectIds(state.vault.tasks, project)
  const mine = (taskIds: string[] | undefined) => !!taskIds?.some((id) => ids.has(id))
  const out = Array.from({ length: weeks }, (_, i) => {
    const monday = addDays(weekStart(now), -7 * (weeks - 1 - i))
    return { week: isoWeek(monday), monday: isoDate(monday), planned: 0, logged: 0 }
  })
  const at = (start: string) => {
    const monday = isoDate(weekStart(new Date(start)))
    return out.find((w) => w.monday === monday)
  }
  const blocks = new Map<string, { start: string; minutes: number }>()
  const all: WeekData[] = Object.values(state.vault.weeks)
  for (const b of state.plan.blocks) if (b.kind !== 'break' && planned(b.id) && mine(b.chunks.map((c) => c.taskId))) blocks.set(`${b.id}|${b.start}`, { start: b.start, minutes: minutesBetween(b.start, b.end) })
  for (const p of all.flatMap((w) => w.pins)) if (planned(p.blockId) && mine(p.taskIds)) blocks.set(`${p.blockId}|${p.start}`, { start: p.start, minutes: minutesBetween(p.start, p.end) })
  for (const l of all.flatMap((w) => w.log)) {
    if (planned(l.blockId) && mine(l.taskIds)) blocks.set(`${l.blockId}|${l.start}`, { start: l.start, minutes: l.plannedMin })
    const week = at(l.start)
    if (week && l.status !== 'skipped' && mine(l.taskIds)) week.logged += l.actualMin
  }
  for (const b of blocks.values()) {
    const week = at(b.start)
    if (week) week.planned += b.minutes
  }
  return out
}

export interface Day {
  day: string
  minutes: number
  /** Tasks checked off that day (their check-off blocks). */
  done: number
  /** 0 nothing, then by time. */
  level: 0 | 1 | 2 | 3 | 4
}

/**
 * Days of the last weeks, Monday first, up to today. A day counts with logged time or a finished task: a check-off,
 * or, for an archived task without one, the day it was archived (`fromArchive` counts those shown).
 */
export function workedDays(state: Pick<AppState, 'vault'>, project: ProjectDashboard, weeks = 16, now = new Date()): { days: Day[]; worked: number; gap: number; fromArchive: number } {
  const ids = projectIds(state.vault.tasks, project)
  const byDay = new Map<string, { minutes: number; done: number }>()
  const checkOffs: CheckOff[] = []
  for (const l of Object.values(state.vault.weeks).flatMap((w) => w.log)) {
    if (l.status === 'skipped' || !l.taskIds?.some((id) => ids.has(id))) continue
    const day = isoDate(new Date(l.start))
    const d = byDay.get(day) ?? { minutes: 0, done: 0 }
    d.minutes += l.actualMin
    if (l.blockId.startsWith('done:')) {
      d.done++
      checkOffs.push({ day, title: l.title, taskIds: l.taskIds })
    }
    byDay.set(day, d)
  }
  const finished = (project.archived ?? []).filter((t) => t.status === 'done')
  const archiveOnly = doneDays(finished, checkOffs, new Set(state.vault.tasks.map((t) => t.id))).flatMap((d) => (!d.logged && d.day ? [d.day] : []))
  for (const day of archiveOnly) {
    const d = byDay.get(day) ?? { minutes: 0, done: 0 }
    d.done++
    byDay.set(day, d)
  }
  const from = addDays(weekStart(now), -7 * (weeks - 1))
  const today = isoDate(now)
  const days: Day[] = []
  for (let i = 0; i < weeks * 7; i++) {
    const day = isoDate(addDays(from, i))
    if (day > today) break
    const { minutes, done } = byDay.get(day) ?? { minutes: 0, done: 0 }
    const level = !minutes && !done ? 0 : minutes < 40 ? 1 : minutes < 80 ? 2 : minutes < 120 ? 3 : 4
    days.push({ day, minutes, done, level })
  }
  // Gaps count from the first day worked.
  let gap = 0
  let run = 0
  const first = days.findIndex((d) => d.level)
  for (const d of first < 0 ? [] : days.slice(first)) {
    run = d.level ? 0 : run + 1
    gap = Math.max(gap, run)
  }
  const shown = new Set(days.map((d) => d.day))
  return { days, worked: days.filter((d) => d.level).length, gap, fromArchive: archiveOnly.filter((d) => shown.has(d)).length }
}
