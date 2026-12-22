// A project dashboard spec: the user's own file, read-only for the app. A small fixed schema, so it can only
// choose among what the app already knows how to show (no queries, paths, links or markup).

export const DASHBOARD_WIDGETS = ['next-actions', 'deadlines', 'progress', 'time', 'results', 'proposals'] as const
export type DashboardWidget = (typeof DASHBOARD_WIDGETS)[number]

export const MAX_DASHBOARD_BYTES = 16 * 1024
const MAX_LABEL = 80
const KEYS = ['version', 'project', 'area', 'widgets']

export interface DashboardSpec {
  version: 1
  /** Shown as written. */
  label: string
  /** A key of one of the user's areas. */
  area: string
  widgets: DashboardWidget[]
}

export type DashboardRead =
  | { status: 'absent' }
  /** The id or the file behind it leads outside the vault: nothing was read. */
  | { status: 'out_of_scope' }
  | { status: 'invalid'; reason: string }
  | { status: 'ok'; spec: DashboardSpec }

/** Every spec file in the vault, with when it was read (ISO, UTC) and when the task list last changed. */
export interface DashboardList {
  readAt: string
  tasksChangedAt?: string
  projects: { id: string; read: DashboardRead }[]
}

/** A file name without the extension: no separators, and it can't start with a dot. */
export const isProjectId = (id: string) => /^[\p{L}\p{N}][\p{L}\p{M}\p{N} _.-]{0,63}$/u.test(id)

/** Checks the parsed document. Anything unexpected refuses the whole spec rather than showing part of it. */
export function checkDashboard(data: unknown, areas: string[]): DashboardRead {
  const invalid = (reason: string): DashboardRead => ({ status: 'invalid', reason })
  if (!data || typeof data !== 'object' || Array.isArray(data)) return invalid('Expected a list of settings.')
  const unknown = Object.keys(data).find((k) => !KEYS.includes(k))
  if (unknown !== undefined) return invalid(`Unknown setting: ${unknown.slice(0, 40)}`)
  const { version, project, area, widgets } = data as Record<string, unknown>
  if (version !== 1) return invalid('version must be 1.')
  if (typeof project !== 'string' || !project.trim() || project.length > MAX_LABEL || /[\p{Cc}\u2028\u2029]/u.test(project)) return invalid(`project must be one line of at most ${MAX_LABEL} characters.`)
  if (typeof area !== 'string' || !areas.includes(area)) return invalid('area must be the key of one of your areas.')
  if (!Array.isArray(widgets) || !widgets.length || widgets.length > DASHBOARD_WIDGETS.length || !widgets.every((w) => DASHBOARD_WIDGETS.includes(w))) return invalid(`widgets must be a list from: ${DASHBOARD_WIDGETS.join(', ')}.`)
  if (new Set(widgets).size !== widgets.length) return invalid('widgets must not repeat.')
  return { status: 'ok', spec: { version, label: project, area, widgets: widgets as DashboardWidget[] } }
}
