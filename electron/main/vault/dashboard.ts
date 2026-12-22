import { closeSync, constants, fstatSync, openSync, readSync, readdirSync, realpathSync } from 'node:fs'
import { isAbsolute, join, relative, sep } from 'node:path'
import { load } from 'js-yaml'
import { DEFAULT_WIDGETS, MAX_DASHBOARD_BYTES, checkDashboard, isProjectId, slugOf, type DashboardRead, type ProjectDashboard } from '@shared/dashboard'
import { resolveCategory } from '@shared/categories'
import { ARCHIVE_DIR, PREFERENCES_FILE, PROJECTS_DIR, TODOS_FILE, dashboardFile } from '@shared/paths'
import type { CategoryPref, Task } from '@shared/types'
import { parseTasks, taskId } from './parser'
import { DEFAULT_PREFERENCES, parsePreferences } from './preferences'

const MAX_PREFERENCES_BYTES = 1024 * 1024
const MAX_HUB_BYTES = 1024 * 1024
const MAX_ARCHIVE_BYTES = 4 * 1024 * 1024
// The frontmatter between two --- lines; what follows is the user's notes.
const FRONT_RE = /^\uFEFF?---\r?\n(?:([\s\S]*?)\r?\n)??(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/
// macOS O_NOFOLLOW_ANY (not in Node's constants): no part of the path may be a link, so a folder swapped for one
// after the containment check fails to open.
const NO_LINKS = process.platform === 'darwin' ? 0x20000000 : constants.O_NOFOLLOW

type Refused = Extract<DashboardRead, { status: 'absent' | 'out_of_scope' | 'invalid' }>

/** The real path of a vault file or folder, or null when a link leads it outside the vault. Throws when missing. */
function realInside(vault: string, rel: string): string | null {
  const root = realpathSync(vault)
  const path = realpathSync(join(root, rel))
  const inside = relative(root, path)
  return inside === '..' || inside.startsWith(`..${sep}`) || isAbsolute(inside) ? null : path
}

/** A vault file of at most `max` bytes. Symlinks are followed only while they stay inside the vault. */
function readInside(vault: string, rel: string, max: number): string | Refused {
  try {
    const path = realInside(vault, rel)
    if (path === null) return { status: 'out_of_scope' }
    // NONBLOCK: a pipe in the file's place must not hang the app.
    const file = openSync(path, constants.O_RDONLY | constants.O_NONBLOCK | NO_LINKS)
    try {
      if (!fstatSync(file).isFile()) return { status: 'invalid', reason: 'Not a file.' }
      // One byte over the limit, counted while reading: the file can grow after any size check.
      const buffer = Buffer.alloc(max + 1)
      let length = 0
      let n = 0
      do {
        n = readSync(file, buffer, length, buffer.length - length, null)
        length += n
      } while (n && length < buffer.length)
      return length > max ? { status: 'invalid', reason: 'The file is too large.' } : buffer.toString('utf8', 0, length)
    } finally {
      closeSync(file)
    }
  } catch (e) {
    const code = (e as NodeJS.ErrnoException).code
    return code === 'ENOENT' ? { status: 'absent' } : { status: 'invalid', reason: `The file can't be read (${code}).` }
  }
}

/** The project's title and the todo headings that are its own: named like its note's file or its `# ` title. */
function hubOf(vault: string, id: string): { title?: string; headings: string[] } {
  const hub = readInside(vault, `${PROJECTS_DIR}/${id}.md`, MAX_HUB_BYTES)
  const title = typeof hub === 'string' ? hub.replace(FRONT_RE, '').match(/^# +(.+?)\s*$/m)?.[1] : undefined
  return { title, headings: [id, title ?? ''].map(slugOf).filter(Boolean) }
}

/** Reads one project's spec and checks it against the user's areas and the project's headings. */
export function readDashboard(vault: string, project: string): DashboardRead {
  if (!isProjectId(project)) return { status: 'out_of_scope' }
  const text = readInside(vault, dashboardFile(project), MAX_DASHBOARD_BYTES)
  if (typeof text !== 'string') return text
  const front = text.match(FRONT_RE)
  if (!front) return { status: 'invalid', reason: 'The settings belong at the top of the file, between two --- lines.' }
  const prefs = readInside(vault, PREFERENCES_FILE, MAX_PREFERENCES_BYTES)
  if (typeof prefs !== 'string' && prefs.status !== 'absent') return { status: 'invalid', reason: "Your areas can't be read from the preferences file." }
  let areas: string[]
  try {
    areas = (typeof prefs === 'string' ? parsePreferences(prefs) : DEFAULT_PREFERENCES).categories.map((c) => c.key)
  } catch {
    return { status: 'invalid', reason: "Your areas can't be read from the preferences file." }
  }
  try {
    return checkDashboard(load(front[1] ?? ''), areas, hubOf(vault, project).headings)
  } catch {
    return { status: 'invalid', reason: 'Not valid YAML.' }
  }
}

/** The projects are the hub files directly in the projects folder; the folders beside them hold their parts. */
function projectIds(vault: string): string[] {
  try {
    const dir = realInside(vault, PROJECTS_DIR)
    if (dir === null) return []
    return readdirSync(dir, { withFileTypes: true })
      .filter((e) => (e.isFile() || e.isSymbolicLink()) && e.name.endsWith('.md') && e.name !== 'README.md')
      .map((e) => e.name.slice(0, -'.md'.length))
      .filter(isProjectId)
      .sort()
  } catch {
    return []
  }
}

/** The archived tasks, under the heading path they had in the task file. Null when a file can't be read. */
export function readArchive(vault: string, categories: CategoryPref[]): Task[] | null {
  let names: string[]
  try {
    const dir = realInside(vault, ARCHIVE_DIR)
    if (dir === null) return null
    names = readdirSync(dir).filter((f) => /^done-\d{4}\.md$/.test(f)).sort()
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'ENOENT' ? [] : null
  }
  const out: Task[] = []
  for (const name of names) {
    const text = readInside(vault, `${ARCHIVE_DIR}/${name}`, MAX_ARCHIVE_BYTES)
    if (typeof text !== 'string') return null
    // The archive keeps each task's headings as one "### A › B" line.
    for (const t of parseTasks(text, TODOS_FILE, categories, new Date()).tasks) {
      const path = t.section.at(-1)?.split(' › ') ?? []
      out.push({ ...t, section: path, category: resolveCategory(path, categories) })
    }
  }
  return out
}

/**
 * The ids a project's tasks, open and archived, may have logged time under. An id numbers the tasks of one title
 * under one heading, and archiving renumbers them (the archive doesn't keep the old number). They all belong to
 * the same project, so every number up to their count is taken.
 */
export function timeIds(tasks: Pick<Task, 'section' | 'title'>[]): string[] {
  const seen = new Map<string, number>()
  return tasks.map((t) => {
    const key = `${t.section.join('>')}|${t.title.toLowerCase()}`
    const n = seen.get(key) ?? 0
    seen.set(key, n + 1)
    return taskId(TODOS_FILE, t.section, t.title, n)
  })
}

/** Every project's dashboard, without its results and tasks. */
export function readProjects(vault: string): Omit<ProjectDashboard, 'results' | 'archived' | 'timeIds'>[] {
  return projectIds(vault).map((id) => {
    const { title, headings } = hubOf(vault, id)
    const read = readDashboard(vault, id)
    const spec = read.status === 'ok' ? read.spec : undefined
    const problem = read.status === 'invalid' ? read.reason : read.status === 'out_of_scope' ? 'The file leads outside the vault. Nothing was read.' : undefined
    return {
      id,
      label: spec?.project ?? title ?? id,
      headings: spec?.project ? [slugOf(spec.project)] : headings,
      area: spec?.area,
      widgets: spec?.widgets ?? DEFAULT_WIDGETS,
      ...(problem ? { problem } : {})
    }
  })
}
