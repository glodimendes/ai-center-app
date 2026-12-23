// A project's past, for its burn-up: the task list and the archive as the vault's git history had them at the end of
// each week (read-only git commands). Weeks it doesn't reach get the finished tasks the check-off log and the
// archive can date; the total then is unknown.
import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { inProject, type ProjectCount, type ProjectDashboard } from '@shared/dashboard'
import { ARCHIVE_DIR, TODOS_FILE } from '@shared/paths'
import { doneDays, type CheckOff } from '@shared/record'
import { addDays, isoDate, weekStart } from '@shared/time'
import type { CategoryPref, Task } from '@shared/types'
import { formerIds } from './dashboard'
import { parseTasks } from './parser'
import { resolveCategory } from '@shared/categories'

/** How many weeks the burn-up goes back, the running one included. */
const HISTORY_WEEKS = 8

export interface Snapshot {
  todos: string
  archives: string[]
}

/** A week's files never change, so they are read once per commit. */
const cache = new Map<string, Snapshot>()

const run = promisify(execFile)
const git = async (vault: string, args: string[]) => (await run('git', ['-C', vault, ...args], { encoding: 'utf8', timeout: 10_000, maxBuffer: 8 * 1024 * 1024, env: { ...process.env, GIT_OPTIONAL_LOCKS: '0' } })).stdout

async function snapshot(vault: string, rev: string): Promise<Snapshot> {
  const key = `${vault}\0${rev}`
  const known = cache.get(key)
  if (known) return known
  const names = (await git(vault, ['ls-tree', '-z', '--name-only', rev, '--', TODOS_FILE, `${ARCHIVE_DIR}/`])).split('\0')
  const blob = (path: string) => git(vault, ['cat-file', 'blob', `${rev}:${path}`])
  const out = { todos: names.includes(TODOS_FILE) ? await blob(TODOS_FILE) : '', archives: await Promise.all(names.filter((n) => /\/done-\d{4}\.md$/.test(n)).map(blob)) }
  if (cache.size > 100) cache.clear()
  cache.set(key, out)
  return out
}

/** The files as they stood when each of the last weeks ended, oldest first; null for a week before the first commit, or without a git history at all. */
export async function weekEnds(vault: string, now: Date): Promise<(Snapshot | null)[] | null> {
  if (!existsSync(join(vault, '.git'))) return null
  try {
    return await Promise.all(Array.from({ length: HISTORY_WEEKS - 1 }, async (_, i) => {
      const end = addDays(weekStart(now), -7 * (HISTORY_WEEKS - 2 - i))
      const rev = (await git(vault, ['rev-list', '-1', `--before=${end.toISOString()}`, 'HEAD'])).trim()
      return rev ? snapshot(vault, rev) : null
    }))
  } catch {
    // A repository without a commit, or no git on this computer.
    return null
  }
}

type Project = Pick<ProjectDashboard, 'headings' | 'taken' | 'area'>

interface Row {
  ids: string[]
  title: string
  done: boolean
  min: number
  unestimated: boolean
  archivedOn?: string
}

/** The project's tasks in one snapshot. Canceled tasks count in neither number. */
function rows(at: Snapshot, project: Project, categories: CategoryPref[], now: Date): Row[] {
  const files: (Task & { archivedOn?: string })[][] = [parseTasks(at.todos, TODOS_FILE, categories, now).tasks]
  for (const text of at.archives) {
    // The archive keeps each task's headings as one "### A › B" line, under the day it was archived.
    files.push(parseTasks(text, TODOS_FILE, categories, now).tasks.map((t) => {
      const section = t.section.at(-1)?.split(' › ') ?? []
      return { ...t, section, category: resolveCategory(section, categories), archivedOn: t.section[0]?.match(/^\d{4}-\d{2}-\d{2}/)?.[0] }
    }))
  }
  // An archived line's id is the one it had in the task list, not the one its place in the archive gives.
  const all = files.flat()
  const former = formerIds(all)
  const idsOf = new Map(all.map((t, i) => [t, i < files[0].length ? [t.id] : former[i]]))
  return files.flatMap((tasks) => {
    const mine = tasks.filter((t) => inProject(t, project) && t.status !== 'canceled')
    const byId = new Map(mine.map((t) => [t.id, t]))
    // An estimate on a task with estimated subtasks is their sum written again: only the parts count.
    const below = (t: Task): boolean => t.childIds.some((id) => { const c = byId.get(id); return !!c && (c.estimateMin !== undefined || below(c)) })
    const under = (t: Task): boolean => { const p = t.parentId ? byId.get(t.parentId) : undefined; return !!p && (p.estimateMin !== undefined || under(p)) }
    return mine.map((t) => ({
      ids: idsOf.get(t)!,
      title: t.title,
      done: t.status === 'done' || t.done,
      min: below(t) ? 0 : (t.estimateMin ?? 0),
      unestimated: t.estimateMin === undefined && !below(t) && !under(t),
      archivedOn: t.archivedOn
    }))
  })
}

const sum = (list: Row[]) => list.reduce((n, r) => n + r.min, 0)

function count(list: Row[]): ProjectCount {
  const done = list.filter((r) => r.done)
  return { total: list.length, done: done.length, totalMin: sum(list), doneMin: sum(done), unestimated: list.filter((r) => r.unestimated).length }
}

/** One point per week end, then now. `past` is `weekEnds`; `checkOffs` are the project's check-off blocks. */
export function historyPoints(past: (Snapshot | null)[] | null, current: Snapshot, checkOffs: CheckOff[], project: Project, categories: CategoryPref[], now: Date): ProjectCount[] {
  const today = rows(current, project, categories, now)
  const done = today.filter((r) => r.done)
  const days = doneDays(done, checkOffs, new Set(parseTasks(current.todos, TODOS_FILE, categories, now).tasks.map((t) => t.id)))
  const points = (past ?? Array<null>(HISTORY_WEEKS - 1).fill(null)).map((at, i): ProjectCount => {
    if (at) return count(rows(at, project, categories, now))
    const next = isoDate(addDays(weekStart(now), -7 * (HISTORY_WEEKS - 2 - i)))
    return { ...count(done.filter((_, j) => days[j].day !== undefined && days[j].day! < next)), unestimated: 0, recorded: true }
  })
  const undated = done.filter((_, j) => days[j].day === undefined)
  return [...points, { ...count(today), undated: undated.length, undatedMin: sum(undated) }]
}
