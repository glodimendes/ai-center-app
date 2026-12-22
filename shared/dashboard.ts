// A project dashboard: every project hub gets the default one, and the optional spec in the frontmatter of its
// dashboard file (shared/paths.ts, the user's own, read-only for the app) narrows or reorders it. A small fixed
// schema, so it can only choose among what the app already knows how to show (no queries, paths, links or markup).

import type { TaskStatus } from './types'

export const DASHBOARD_WIDGETS = ['next-actions', 'deadlines', 'progress', 'time', 'results', 'proposals'] as const
export type DashboardWidget = (typeof DASHBOARD_WIDGETS)[number]
export const DEFAULT_WIDGETS: DashboardWidget[] = ['next-actions', 'deadlines', 'results', 'time']

export const MAX_DASHBOARD_BYTES = 16 * 1024
const MAX_LABEL = 80
const KEYS = ['version', 'project', 'area', 'widgets']

export interface DashboardSpec {
  version: 1
  /** The note's file name or title: shown as written, and the only one of those headings to look under. */
  project?: string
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

/** What one project's screen shows. */
export interface ProjectDashboard {
  id: string
  label: string
  /** Slugs of the todo headings that hold the project's tasks. */
  headings: string[]
  area?: string
  widgets: DashboardWidget[]
  /** Why the project's spec is not used; the default is shown instead. */
  problem?: string
  /** The latest results posted for the project, newest first. */
  results: { path: string; title: string; source: string; created: string }[]
  /** Its tasks already moved to the archive. Null: the archive couldn't be read. */
  archived: { status?: TaskStatus }[] | null
  /** Every id its logged time may be filed under (`timeIds`). */
  timeIds: string[]
}

/** Every project in the vault, with when it was read (ISO, UTC) and when the task list last changed. */
export interface DashboardList {
  readAt: string
  tasksChangedAt?: string
  projects: ProjectDashboard[]
}

/** A file name without the extension: no separators, no control characters, and it can't start with a dot. */
export const isProjectId = (id: string) => /^[^./\\\p{Cc}][^/\\\p{Cc}]{0,99}$/u.test(id)

/** How headings and project names are compared: case, Markdown marks and punctuation don't count. */
export const slugOf = (text: string) => text.normalize('NFC').toLowerCase().replace(/[*`]/g, '').replace(/[^\p{L}\p{M}\p{N}]+/gu, '-').replace(/^-|-$/g, '')

/** Under one of the project's headings, and in its area when the spec names one. */
export const inProject = (at: { section: string[]; category: string }, project: { headings: string[]; area?: string }) =>
  (!project.area || at.category === project.area) && at.section.some((h) => project.headings.includes(slugOf(h)))

/** A result belongs to a project when its ref is the project id, or starts with it and ":" or "/", or it was sent under the project's name. */
export function isProjectResult(result: { ref?: string; source: string }, id: string): boolean {
  if (slugOf(result.source) === slugOf(id)) return true
  const ref = result.ref?.toLowerCase()
  const want = id.toLowerCase()
  return ref === want || !!ref?.startsWith(`${want}:`) || !!ref?.startsWith(`${want}/`)
}

/** Checks the parsed frontmatter. Anything unexpected refuses the whole spec rather than using part of it.
 * `headings` are the project's own (from its note): the spec may pick one of them, never another project's. */
export function checkDashboard(data: unknown, areas: string[], headings: string[]): DashboardRead {
  const invalid = (reason: string): DashboardRead => ({ status: 'invalid', reason })
  if (!data || typeof data !== 'object' || Array.isArray(data)) return invalid('Expected a list of settings.')
  const unknown = Object.keys(data).find((k) => !KEYS.includes(k))
  if (unknown !== undefined) return invalid(`Unknown setting: ${unknown.slice(0, 40)}`)
  const { version, project, area, widgets } = data as Record<string, unknown>
  if (version !== 1) return invalid('version must be 1.')
  if (project !== undefined && (typeof project !== 'string' || !slugOf(project) || project.length > MAX_LABEL || /[\p{Cc}\u2028\u2029]/u.test(project))) return invalid(`project must be one line of at most ${MAX_LABEL} characters.`)
  if (typeof project === 'string' && !headings.includes(slugOf(project))) return invalid("project must be the note's file name or its title.")
  if (area !== undefined && (typeof area !== 'string' || !areas.includes(area))) return invalid('area must be the key of one of your areas.')
  if (widgets !== undefined) {
    if (!Array.isArray(widgets) || !widgets.length || widgets.length > DASHBOARD_WIDGETS.length || !widgets.every((w) => DASHBOARD_WIDGETS.includes(w))) return invalid(`widgets must be a list from: ${DASHBOARD_WIDGETS.join(', ')}.`)
    if (new Set(widgets).size !== widgets.length) return invalid('widgets must not repeat.')
  }
  return { status: 'ok', spec: { version, ...(project !== undefined ? { project: project as string } : {}), ...(area !== undefined ? { area: area as string } : {}), ...(widgets !== undefined ? { widgets: widgets as DashboardWidget[] } : {}) } }
}
