// A project dashboard: every project hub gets the default one, and the optional spec in the frontmatter of its
// dashboard file (shared/paths.ts, the user's own, read-only for the app) narrows or reorders it. A small fixed
// schema, so it can only choose among what the app already knows how to show (no queries, paths, links or markup).

import type { TaskStatus } from './types'
import { HUB_DEADLINE_LABEL, HUB_STATUS_LABEL } from './paths'

export const DASHBOARD_WIDGETS = ['next-actions', 'deadlines', 'progress', 'time', 'results', 'proposals'] as const
export type DashboardWidget = (typeof DASHBOARD_WIDGETS)[number]

export const MAX_DASHBOARD_BYTES = 16 * 1024
export const MAX_PAGE_BYTES = 512 * 1024
const MAX_LABEL = 80
const MAX_HEADING = 200
const MAX_HEADINGS = 10
const KEYS = ['version', 'project', 'headings', 'area', 'widgets']

export interface DashboardSpec {
  version: 1
  /** The label shown; it has no effect on what is shown under it. */
  project?: string
  /** Todo headings, as a name or a full `A › B` path: they replace the match by the note's name and title. */
  headings?: string[]
  /** A key of one of the user's areas. */
  area?: string
  widgets?: DashboardWidget[]
}

export type DashboardRead =
  | { status: 'absent' }
  /** The id or the file behind it leads outside the vault: nothing was read. */
  | { status: 'out_of_scope' }
  | { status: 'invalid'; reason: string }
  | { status: 'ok'; spec: DashboardSpec }

/** A project's own web page, or why it can't be shown (the widgets are shown instead). */
export type DashboardPage = { status: 'ok'; html: string } | { status: 'invalid'; reason: string }

export const PROJECT_STATUSES = ['active', 'paused', 'done', 'archived'] as const
export type ProjectStatus = (typeof PROJECT_STATUSES)[number]

/**
 * Where a hub's lines of interest are: its status line, its deadline line and its `# ` title, as line indexes
 * (-1 without one). Lines in the frontmatter, in code blocks and inside comments don't count; `hidden` holds the
 * lines that start inside a comment.
 */
export function hubLines(lines: string[]): { status: number; deadline: number; title: number; body: number; hidden: Set<number> } {
  const clean = lines.map((l, i) => (i ? l : l.replace(/^\uFEFF/, '')).replace(/\r?\n?$/, ''))
  let body = 0
  if (clean[0]?.trimEnd() === '---') {
    const end = clean.findIndex((l, i) => i > 0 && /^(---|\.\.\.)[ \t]*$/.test(l))
    if (end > 0) body = end + 1
  }
  const found = { status: -1, deadline: -1, title: -1, body, hidden: new Set<number>() }
  let fence = ''
  // What closes the comment that is open: HTML's or Obsidian's.
  let comment: '' | '-->' | '%%' = ''
  for (let i = body; i < clean.length; i++) {
    if (comment) {
      found.hidden.add(i)
      const end = clean[i].indexOf(comment)
      if (end >= 0) comment = openComment(clean, i, clean[i].slice(end + comment.length))
      continue
    }
    const [, mark, rest] = clean[i].match(/^ {0,3}(`{3,}|~{3,})(.*)$/) ?? []
    // As Markdown has it: only a bare run of the same mark, at least as long as the opening one, closes a block.
    if (fence) {
      if (mark && mark[0] === fence[0] && mark.length >= fence.length && !rest.trim()) fence = ''
      continue
    }
    if (mark && !(mark[0] === '`' && rest.includes('`'))) {
      fence = mark
      continue
    }
    const low = clean[i].toLowerCase()
    if (found.status < 0 && low.startsWith(HUB_STATUS_LABEL.toLowerCase())) found.status = i
    if (found.deadline < 0 && low.startsWith(HUB_DEADLINE_LABEL.toLowerCase())) found.deadline = i
    if (found.title < 0 && /^# +\S/.test(clean[i])) found.title = i
    comment = openComment(clean, i, clean[i])
  }
  return found
}

/**
 * The comment left open at the end of line `i` (`text` is what of it is still to read). In the middle of a line an
 * opener counts only when something closes it, and `%%` only at the start of one: a stray mark is plain text.
 */
function openComment(lines: string[], i: number, text: string): '' | '-->' | '%%' {
  let rest = text.replace(/(`+)[^`]*\1/g, '')
  if (/^\s*%%/.test(rest) && rest.indexOf('%%', rest.indexOf('%%') + 2) < 0) return '%%'
  for (let at = rest.indexOf('<!--'); at >= 0; at = rest.indexOf('<!--')) {
    const end = rest.indexOf('-->', at + 2)
    if (end < 0) return !rest.slice(0, at).trim() || lines.slice(i + 1).some((l) => l.includes('-->')) ? '-->' : ''
    rest = rest.slice(end + 3)
  }
  return ''
}

/** A real calendar day written as YYYY-MM-DD. */
export function isDay(text: string): boolean {
  const m = text.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!m) return false
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]))
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3]
}

/** A hub's status (active when it has none or another word) and its own deadline, if it names a real day. */
export function hubMeta(text: string): { status: ProjectStatus; deadline?: string } {
  const lines = text.split('\n')
  const at = hubLines(lines)
  const value = (i: number, label: string) => (i < 0 ? '' : lines[i].replace(/^\uFEFF/, '').slice(label.length).trim())
  const word = value(at.status, HUB_STATUS_LABEL).match(/^[a-z]+/i)?.[0].toLowerCase()
  const day = value(at.deadline, HUB_DEADLINE_LABEL).split(/\s/)[0]
  return { status: PROJECT_STATUSES.find((s) => s === word) ?? 'active', ...(isDay(day) ? { deadline: day } : {}) }
}

/** What one project's screen shows. */
export interface ProjectDashboard {
  id: string
  label: string
  /** The todo headings that are this project's own, each as its `headingKey`. */
  headings: string[]
  /** Claimed headings that aren't: another project's, or disputed. One nested under its own stays out of it. */
  taken?: string[]
  area?: string
  /** Which parts of the default dashboard to show (all of them unless its spec chooses). */
  widgets: DashboardWidget[]
  /** From the hub's `Status:` line. */
  status: ProjectStatus
  /** From the hub's `Deadline:` line. */
  deadline?: string
  /** The hub and the files in the folder beside it, with when each was last changed (ISO). */
  files: { path: string; modified: string }[]
  /** Why the project's spec is not used; the default is shown instead. */
  problem?: string
  /** Absent without a page file. */
  page?: DashboardPage
  /** Headings the project claims but can't show: claimed by another project too, or not in the task list. */
  headingProblems?: string[]
  /** The latest results posted for the project, newest first. */
  results: { path: string; title: string; source: string; created: string; ref?: string }[]
  /** Its tasks already moved to the archive. Null: the archive couldn't be read. */
  archived: { status?: TaskStatus; title?: string; archivedOn?: string; ids?: string[] }[] | null
  /** Every id its logged time may be filed under (`timeIds`). */
  timeIds: string[]
}

/** Every project in the vault, with when it was read (ISO, UTC) and when the task list last changed. */
export interface DashboardList {
  readAt: string
  tasksChangedAt?: string
  projects: ProjectDashboard[]
  /** The Up.computer app is installed on this computer. */
  upComputer?: boolean
}

/** A project's tasks counted at one moment: tasks done of all, and their estimates in minutes. */
export interface ProjectCount {
  total: number
  done: number
  totalMin: number
  doneMin: number
  /** Tasks with no estimate of their own or below them: they count as 0 h. */
  unestimated: number
  /** A week the git history doesn't reach: only dated finished tasks are known, so the total is at least this. */
  recorded?: boolean
  /** On the last point: finished tasks with no date, which no `recorded` week includes. */
  undated?: number
  undatedMin?: number
}

/** The counts at the end of each of the last 7 weeks, then now; from the vault's git history, else its dated records. */
export interface ProjectHistory {
  /** The vault has a git history. */
  git: boolean
  points: ProjectCount[]
}

/** A file name without the extension: no separators, no control characters, and it can't start with a dot. */
export const isProjectId = (id: string) => /^[^./\\\p{Cc}][^/\\\p{Cc}]{0,99}$/u.test(id)

/** How headings and project names are compared: case, Markdown marks and punctuation don't count. */
export const slugOf = (text: string) => text.normalize('NFC').toLowerCase().replace(/[*`]/g, '').replace(/[^\p{L}\p{M}\p{N}]+/gu, '-').replace(/^-|-$/g, '')

/** A heading path as ownership compares it. */
export const headingKey = (path: string[]) => path.map(slugOf).join('›')

/** Under one of the project's headings, at any depth, and in its area when the spec names one. The innermost claimed heading decides. */
export function inProject(at: { section: string[]; category: string }, project: { headings: string[]; taken?: string[]; area?: string }): boolean {
  if (project.area && at.category !== project.area) return false
  for (let i = at.section.length; i > 0; i--) {
    const key = headingKey(at.section.slice(0, i))
    if (project.headings.includes(key)) return true
    if (project.taken?.includes(key)) return false
  }
  return false
}

/** The one project a result's ref points to: the longest id that is the ref, or that it continues with ":" or "/". */
export function resultProject(ref: string | undefined, ids: string[]): string | undefined {
  const got = ref?.toLowerCase()
  if (!got) return undefined
  return ids
    .filter((id) => {
      const want = id.toLowerCase()
      return got === want || got.startsWith(`${want}:`) || got.startsWith(`${want}/`)
    })
    .sort((a, b) => b.length - a.length)[0]
}

/** Checks the parsed frontmatter. Anything unexpected refuses the whole spec rather than using part of it. */
export function checkDashboard(data: unknown, areas: string[]): DashboardRead {
  const invalid = (reason: string): DashboardRead => ({ status: 'invalid', reason })
  if (!data || typeof data !== 'object' || Array.isArray(data)) return invalid('Expected a list of settings.')
  const unknown = Object.keys(data).find((k) => !KEYS.includes(k))
  if (unknown !== undefined) return invalid(`Unknown setting: ${unknown.slice(0, 40)}`)
  const { version, project, headings, area, widgets } = data as Record<string, unknown>
  if (version !== 1) return invalid('version must be 1.')
  if (project !== undefined && (typeof project !== 'string' || !slugOf(project) || project.length > MAX_LABEL || /[\p{Cc}\u2028\u2029]/u.test(project))) return invalid(`project must be one line of at most ${MAX_LABEL} characters.`)
  if (headings !== undefined) {
    const heading = (h: unknown) => typeof h === 'string' && h.length <= MAX_HEADING && !/[\p{Cc}\u2028\u2029]/u.test(h) && h.split('›').every((part) => slugOf(part))
    if (!Array.isArray(headings) || !headings.length || headings.length > MAX_HEADINGS || !headings.every(heading)) return invalid(`headings must be a list of 1 to ${MAX_HEADINGS} todo headings.`)
  }
  if (area !== undefined && (typeof area !== 'string' || !areas.includes(area))) return invalid('area must be the key of one of your areas.')
  if (widgets !== undefined) {
    if (!Array.isArray(widgets) || !widgets.length || widgets.length > DASHBOARD_WIDGETS.length || !widgets.every((w) => DASHBOARD_WIDGETS.includes(w))) return invalid(`widgets must be a list from: ${DASHBOARD_WIDGETS.join(', ')}.`)
    if (new Set(widgets).size !== widgets.length) return invalid('widgets must not repeat.')
  }
  return { status: 'ok', spec: { version, ...(project !== undefined ? { project: project as string } : {}), ...(headings !== undefined ? { headings: headings as string[] } : {}), ...(area !== undefined ? { area: area as string } : {}), ...(widgets !== undefined ? { widgets: widgets as DashboardWidget[] } : {}) } }
}
