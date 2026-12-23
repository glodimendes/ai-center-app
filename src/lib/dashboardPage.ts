// A project's own dashboard page: its policy, what it is told and what it may ask for. The page is
// untrusted: it gets one project's listed fields and can only ask to be taken somewhere in the app.
import type { AppState } from '@shared/api'
import { inProject, type ProjectDashboard } from '@shared/dashboard'
import { DNS_OFF, PAGE_REQUEST, type PageStop } from '@shared/dashboard-view'
import { deadlines, progress, projectProposals, weeklyMinutes } from './dashboard'

export const PAGE_CSP = "default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; font-src data:; base-uri 'none'; form-action 'none'"

const LOAD_LIMIT_MS = 5000

/** Starts the clock on a page's load: `onFail` unless the returned function is called in time. */
export function loadLimit(onFail: () => void) {
  const timer = setTimeout(onFail, LOAD_LIMIT_MS)
  return () => clearTimeout(timer)
}

const WHY: Record<PageStop, string> = {
  load: `didn't load within ${LOAD_LIMIT_MS / 1000} seconds`,
  stopped: 'stopped or closed itself',
  moved: 'left for another address',
  hung: 'stopped responding',
  flood: 'sent the app too many messages'
}

/** A version of a page that was given up, and why. */
export type PageFailure = { page: string; why: PageStop }

/** What the screen shows for a project's page: the page, or the default dashboard, with a line when the page `failed`. */
export function pageShown(file: string, page: string | undefined, show: 'page' | 'widgets', failed: PageFailure | undefined) {
  const broken = page !== undefined && failed?.page === page
  return {
    broken,
    /** The HTML to show, when the page is what shows. */
    framed: show === 'page' && !broken ? page : undefined,
    line: broken && show === 'page' ? `${file} ${WHY[failed.why]}, so this is the default dashboard.` : undefined
  }
}

/** The user's page with the policy put before anything of its own, so nothing in it runs, loads or looks up without it. */
export const pageDocument = (html: string) =>
  `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${PAGE_CSP}">${DNS_OFF}${html.replace(/^\uFEFF/, '')}`

/** Every field is written out here: nothing reaches the page by being added to a task or a project. */
export function dashboardMessage(state: AppState, project: ProjectDashboard, readAt: string, now = new Date()) {
  const tasks = state.vault.tasks.filter((t) => inProject(t, project))
  const proposals = projectProposals(state.feed.proposals, state.vault.sections, project)
  const { done, total } = progress(state.vault.tasks, project, project.archived)
  return {
    type: 'ai-center/dashboard' as const,
    version: 1 as const,
    data: {
      asOf: readAt,
      label: project.label,
      tasks: tasks.map((t) => ({ id: t.id, title: t.title, status: t.status ?? (t.done ? 'done' : 'todo'), due: t.due ?? null, priority: t.priority, heading: t.section.join(' › ') })),
      deadlines: deadlines(state.vault.tasks, project).map((t) => ({ id: t.id, title: t.title, due: t.due! })),
      progress: { done, total },
      time: weeklyMinutes(state.vault.weeks, state.vault.tasks, project, project.timeIds, now).map(({ monday, minutes }) => ({ monday, minutes })),
      results: project.results.map((r) => ({ title: r.title, created: r.created, ref: r.ref ?? null })),
      proposals: { count: proposals.length, titles: proposals.map((p) => p.text) }
    }
  }
}

export type PageRequest = { target: 'task'; id: string } | { target: 'review' }

/**
 * The one message the app takes from a page: `open`, for one of the project's own tasks or for Home, where
 * things wait for review. It arrives as a console line of the page's; anything else is ignored.
 */
export function pageRequest(line: string, taskIds: string[]): PageRequest | null {
  if (!line.startsWith(PAGE_REQUEST)) return null
  let m: { type?: unknown; target?: unknown; id?: unknown } | null
  try {
    m = JSON.parse(line.slice(PAGE_REQUEST.length))
  } catch {
    return null
  }
  if (!m || typeof m !== 'object' || m.type !== 'open') return null
  if (m.target === 'review') return { target: 'review' }
  if (m.target === 'task' && typeof m.id === 'string' && taskIds.includes(m.id)) return { target: 'task', id: m.id }
  return null
}

/** The page's request on screen. Once dismissed, this showing of the page isn't heard again. */
export type Asking = { asked: PageRequest | null; muted: boolean }
export function asking(state: Asking, event: PageRequest | 'dismiss' | 'opened'): Asking {
  if (event === 'dismiss') return { asked: null, muted: true }
  if (event === 'opened') return { ...state, asked: null }
  return state.muted ? state : { ...state, asked: event }
}
