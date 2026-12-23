import { closeSync, constants, fstatSync, lstatSync, openSync, readSync, readdirSync, realpathSync, statSync } from 'node:fs'
import { isAbsolute, join, relative, sep } from 'node:path'
import { load } from 'js-yaml'
import { parse, type DefaultTreeAdapterTypes } from 'parse5'
import { DASHBOARD_WIDGETS, MAX_DASHBOARD_BYTES, MAX_PAGE_BYTES, checkDashboard, headingKey, hubMeta, isProjectId, slugOf, type DashboardPage, type DashboardRead, type ProjectDashboard } from '@shared/dashboard'
import { resolveCategory } from '@shared/categories'
import { ARCHIVE_DIR, PREFERENCES_FILE, PROJECTS_DIR, TODOS_FILE, dashboardFile, dashboardPageFile, hubFile } from '@shared/paths'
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
function readInside(vault: string, rel: string, max: number, strict = false): string | Refused {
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
      if (length > max) return { status: 'invalid', reason: 'The file is too large.' }
      if (!strict) return buffer.toString('utf8', 0, length)
      try {
        return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(buffer.subarray(0, length))
      } catch {
        return { status: 'invalid', reason: 'The file is not UTF-8 text.' }
      }
    } finally {
      closeSync(file)
    }
  } catch (e) {
    const code = (e as NodeJS.ErrnoException).code
    return code === 'ENOENT' ? { status: 'absent' } : { status: 'invalid', reason: `The file can't be read (${code}).` }
  }
}

function readHub(vault: string, id: string): string {
  const hub = readInside(vault, hubFile(id), MAX_HUB_BYTES)
  return typeof hub === 'string' ? hub : ''
}

const titleOf = (hub: string) => hub.replace(/^\uFEFF/, '').replace(FRONT_RE, '').match(/^# +(.+?)\s*$/m)?.[1]

/** The hub to write to: a plain UTF-8 file inside the vault, never a link. Throws otherwise. */
export function hubForWriting(vault: string, id: string): string {
  const refuse = (why: string) => new Error(`${hubFile(id)} wasn't changed. ${why}`)
  if (!projectIds(vault).includes(id)) throw refuse('It is not a project note.')
  if (lstatSync(join(vault, hubFile(id))).isSymbolicLink()) throw refuse('It is a link to another file.')
  const text = readInside(vault, hubFile(id), MAX_HUB_BYTES, true)
  if (typeof text !== 'string') throw refuse(text.status === 'invalid' ? text.reason : 'It leads outside the vault or is gone.')
  return text
}

const MAX_FILES = 50

/** The hub and the files directly in the folder beside it. Names and times only, nothing is opened. */
function projectFiles(vault: string, id: string): ProjectDashboard['files'] {
  const entry = (path: string) => {
    try {
      const real = realInside(vault, path)
      const stat = real === null ? null : statSync(real)
      return stat?.isFile() ? [{ path, modified: stat.mtime.toISOString() }] : []
    } catch {
      return []
    }
  }
  let names: string[] = []
  try {
    const dir = realInside(vault, `${PROJECTS_DIR}/${id}`)
    if (dir !== null) names = readdirSync(dir).filter((f) => !f.startsWith('.')).sort().slice(0, MAX_FILES)
  } catch {
    /* no folder */
  }
  return [...entry(hubFile(id)), ...names.flatMap((f) => entry(`${PROJECTS_DIR}/${id}/${f}`))]
}

/** Reads one project's spec and checks it against the user's areas. */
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
    return checkDashboard(load(front[1] ?? ''), areas)
  } catch {
    return { status: 'invalid', reason: 'Not valid YAML.' }
  }
}

const UNSEEN = new Set(['base', 'link', 'meta', 'noscript', 'script', 'style', 'template', 'title'])

/** Not an element that never draws, nor one hidden by its own attributes. Style sheets and scripts aren't judged. */
function drawn(n: DefaultTreeAdapterTypes.ChildNode): boolean {
  if (!('attrs' in n) || UNSEEN.has(n.nodeName)) return false
  const attr = (name: string) => n.attrs.find((a) => a.name === name)?.value
  if (attr('hidden') !== undefined || (n.nodeName === 'input' && attr('type')?.toLowerCase() === 'hidden')) return false
  return !/(^|;)\s*display\s*:\s*none\s*(!\s*important\s*)?(;|$)/i.test(attr('style') ?? '')
}

/** Whether the parsed body holds text or an element that draws. Broken markup often leaves it with neither. */
function showsSomething(html: string): boolean {
  const root = parse(html.replace(/^\uFEFF/, '')).childNodes.find((n) => n.nodeName === 'html')
  const body = root && 'childNodes' in root ? root.childNodes.find((n) => n.nodeName === 'body') : undefined
  if (!root || !body || !drawn(root) || !drawn(body) || !('childNodes' in body)) return false
  return body.childNodes.some((n) => (n.nodeName === '#text' ? 'value' in n && !!n.value.trim() : drawn(n)))
}

/** A project's web page, as the user wrote it: read like the spec, never changed. Undefined without one. */
export function readPage(vault: string, project: string): DashboardPage | undefined {
  if (!isProjectId(project)) return undefined
  const text = readInside(vault, dashboardPageFile(project), MAX_PAGE_BYTES, true)
  if (typeof text !== 'string') {
    if (text.status === 'absent') return undefined
    return { status: 'invalid', reason: text.status === 'out_of_scope' ? 'The file leads outside the vault. Nothing was read.' : text.reason }
  }
  if (text.includes('\0')) return { status: 'invalid', reason: 'The file is not UTF-8 text.' }
  if (!text.replace(/^\uFEFF/, '').trim()) return { status: 'invalid', reason: 'The file is empty.' }
  if (!showsSomething(text)) return { status: 'invalid', reason: 'The page has no visible element or text in its body.' }
  return { status: 'ok', html: text }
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
export function readArchive(vault: string, categories: CategoryPref[]): (Task & { archivedOn?: string })[] | null {
  let names: string[]
  try {
    const dir = realInside(vault, ARCHIVE_DIR)
    if (dir === null) return null
    names = readdirSync(dir).filter((f) => /^done-\d{4}\.md$/.test(f)).sort()
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'ENOENT' ? [] : null
  }
  const out: (Task & { archivedOn?: string })[] = []
  for (const name of names) {
    const text = readInside(vault, `${ARCHIVE_DIR}/${name}`, MAX_ARCHIVE_BYTES)
    if (typeof text !== 'string') return null
    // The archive keeps each task's headings as one "### A › B" line.
    for (const t of parseTasks(text, TODOS_FILE, categories, new Date()).tasks) {
      const path = t.section.at(-1)?.split(' › ') ?? []
      // Under the archive's own `## YYYY-MM-DD` heading.
      const archivedOn = t.section[0]?.match(/^\d{4}-\d{2}-\d{2}/)?.[0]
      out.push({ ...t, section: path, category: resolveCategory(path, categories), archivedOn })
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

/** For each task, every id it may have had: which of the same-titled ones under its heading it was is not recorded. */
export function formerIds(tasks: Pick<Task, 'section' | 'title'>[]): string[][] {
  const key = (t: Pick<Task, 'section' | 'title'>) => `${t.section.join('>')}|${t.title.toLowerCase()}`
  const same = new Map<string, number>()
  for (const t of tasks) same.set(key(t), (same.get(key(t)) ?? 0) + 1)
  return tasks.map((t) => Array.from({ length: same.get(key(t))! }, (_, n) => taskId(TODOS_FILE, t.section, t.title, n)))
}

/** A heading of the task list, or of an archived task. */
interface Heading {
  path: string[]
  category: string
}

/**
 * Every project's dashboard, without its results and tasks. Each heading goes to at most one project: the one whose
 * `headings` name it, else the one whose note's name or title matches it. Two claims of the same kind: neither.
 * A task belongs where its innermost claimed heading does (`inProject`).
 */
export function readProjects(vault: string, current: Heading[], archived: Heading[]): Omit<ProjectDashboard, 'results' | 'archived' | 'timeIds'>[] {
  const projects = projectIds(vault).map((id) => {
    const hub = readHub(vault, id)
    const title = titleOf(hub)
    const read = readDashboard(vault, id)
    const spec = read.status === 'ok' ? read.spec : undefined
    const problem = read.status === 'invalid' ? read.reason : read.status === 'out_of_scope' ? 'The file leads outside the vault. Nothing was read.' : undefined
    // A name alone matches the last part of a path, a written path all of it.
    const claims = (spec?.headings ?? [id, title ?? '']).map((text) => ({ text, parts: spec?.headings ? text.split('›').map(slugOf) : [slugOf(text)] }))
    const matches = (claim: (typeof claims)[number], h: Heading) =>
      (!spec?.area || h.category === spec.area) && (claim.parts.length > 1 ? headingKey(h.path) === claim.parts.join('›') : slugOf(h.path.at(-1) ?? '') === claim.parts[0])
    const headingProblems = (spec?.headings ? claims : []).filter((c) => !current.some((h) => matches(c, h))).map((c) => `Heading ${c.text} is not in your task list${spec?.area ? ' in this area' : ''}.`)
    const page = readPage(vault, id)
    return {
      id,
      explicit: !!spec?.headings,
      claims: (h: Heading) => claims.some((c) => matches(c, h)),
      dashboard: { id, label: spec?.project ?? title ?? id, headings: [] as string[], area: spec?.area, widgets: spec?.widgets ?? [...DASHBOARD_WIDGETS], ...hubMeta(hub), files: projectFiles(vault, id), ...(problem ? { problem } : {}), ...(page ? { page } : {}) },
      headingProblems
    }
  })
  // The task list first, so a warning shows the heading as it is written there now.
  const seen = new Set<string>()
  const claimed = new Map<string, { path: string[]; claimants: typeof projects; explicit: boolean }>()
  for (const h of [...current, ...archived]) {
    // Two areas can't share a path: its first part decides the area.
    const key = headingKey(h.path)
    if (!h.path.length || seen.has(key)) continue
    seen.add(key)
    const all = projects.filter((p) => p.claims(h))
    const explicit = all.filter((p) => p.explicit)
    const claimants = explicit.length ? explicit : all
    if (!claimants.length) continue
    claimed.set(key, { path: h.path, claimants, explicit: !!explicit.length })
    const name = h.path.join(' › ')
    if (claimants.length === 1) {
      claimants[0].dashboard.headings.push(key)
      for (const p of all) if (p !== claimants[0]) p.headingProblems.push(`Heading ${name} is shown on ${claimants[0].id}.`)
    } else {
      for (const p of all) p.headingProblems.push(`Heading ${name} is also claimed by ${claimants.filter((o) => o !== p).map((o) => o.id).join(', ')}.`)
    }
  }
  // An explicit claim under another project's heading takes that part away from it: say so there too.
  for (const { path, claimants, explicit } of claimed.values()) {
    if (!explicit) continue
    let above
    for (let i = path.length - 1; i > 0 && !above; i--) above = claimed.get(headingKey(path.slice(0, i)))
    if (above?.claimants.length !== 1 || claimants.includes(above.claimants[0])) continue
    above.claimants[0].headingProblems.push(claimants.length === 1 ? `Heading ${path.join(' › ')} is shown on ${claimants[0].id}.` : `Heading ${path.join(' › ')} is claimed by ${claimants.map((p) => p.id).join(', ')}, so it is shown on none.`)
  }
  return projects.map(({ dashboard, headingProblems }) => {
    const taken = [...claimed.keys()].filter((key) => !dashboard.headings.includes(key))
    return { ...dashboard, ...(taken.length ? { taken } : {}), ...(headingProblems.length ? { headingProblems: [...new Set(headingProblems)] } : {}) }
  })
}
