// A project's past, for its burn-up: the task list and the archive as the vault's git history had them at the end of
// each week. Read-only git commands.
import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { inProject, type ProjectCount, type ProjectDashboard } from '@shared/dashboard'
import { ARCHIVE_DIR, TODOS_FILE } from '@shared/paths'
import { addDays, weekStart } from '@shared/time'
import type { CategoryPref, Task } from '@shared/types'
import { parseTasks } from './parser'
import { resolveCategory } from '@shared/categories'

/** How many weeks the burn-up goes back, the running one included. */
export const HISTORY_WEEKS = 8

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

/** The files as they stood when each of the last weeks ended, oldest first. Null without a git history. */
export async function weekEnds(vault: string, now: Date): Promise<Snapshot[] | null> {
  if (!existsSync(join(vault, '.git'))) return null
  try {
    return await Promise.all(Array.from({ length: HISTORY_WEEKS - 1 }, async (_, i) => {
      const end = addDays(weekStart(now), -7 * (HISTORY_WEEKS - 2 - i))
      const rev = (await git(vault, ['rev-list', '-1', `--before=${end.toISOString()}`, 'HEAD'])).trim()
      return rev ? snapshot(vault, rev) : { todos: '', archives: [] }
    }))
  } catch {
    // A repository without a commit, or no git on this computer.
    return null
  }
}

/** The project's tasks in one snapshot. Canceled tasks count in neither number. */
export function countSnapshot(at: Snapshot, project: Pick<ProjectDashboard, 'headings' | 'taken' | 'area'>, categories: CategoryPref[], now: Date): ProjectCount {
  const files: Task[][] = [parseTasks(at.todos, TODOS_FILE, categories, now).tasks]
  for (const text of at.archives) {
    // The archive keeps each task's headings as one "### A › B" line.
    files.push(parseTasks(text, TODOS_FILE, categories, now).tasks.map((t) => {
      const section = t.section.at(-1)?.split(' › ') ?? []
      return { ...t, section, category: resolveCategory(section, categories) }
    }))
  }
  const out: ProjectCount = { total: 0, done: 0, totalMin: 0, doneMin: 0, unestimated: 0 }
  for (const tasks of files) {
    const mine = tasks.filter((t) => inProject(t, project) && t.status !== 'canceled')
    const byId = new Map(mine.map((t) => [t.id, t]))
    // An estimate on a task with estimated subtasks is their sum written again: only the parts count.
    const below = (t: Task): boolean => t.childIds.some((id) => { const c = byId.get(id); return !!c && (c.estimateMin !== undefined || below(c)) })
    const under = (t: Task): boolean => { const p = t.parentId ? byId.get(t.parentId) : undefined; return !!p && (p.estimateMin !== undefined || under(p)) }
    for (const t of mine) {
      const done = t.status === 'done' || t.done
      const min = below(t) ? 0 : (t.estimateMin ?? 0)
      out.total++
      out.totalMin += min
      if (done) {
        out.done++
        out.doneMin += min
      }
      if (t.estimateMin === undefined && !below(t) && !under(t)) out.unestimated++
    }
  }
  return out
}
