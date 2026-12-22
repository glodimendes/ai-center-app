// A project's own dashboard page: the frame it runs in, what it is told and what it may ask for. The page is
// untrusted: it gets one project's listed fields and can only ask to be taken somewhere in the app.
import type { AppState } from '@shared/api'
import { inProject, type ProjectDashboard } from '@shared/dashboard'
import { deadlines, progress, projectProposals, weeklyMinutes } from './dashboard'

/** Scripts only: a null origin, no top navigation, popups, forms or downloads. */
export const PAGE_SANDBOX = 'allow-scripts'

export const PAGE_CSP = "default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; font-src data:; base-uri 'none'; form-action 'none'"

/** The user's page with the policy put before anything of its own, so nothing in it runs or loads without it. */
export const pageDocument = (html: string) =>
  `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${PAGE_CSP}">${html.replace(/^\uFEFF/, '')}`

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
 * things wait for review. Only from that page's frame; anything else is ignored.
 */
export function pageRequest(event: { data: unknown; source: unknown }, frame: unknown, taskIds: string[]): PageRequest | null {
  if (!frame || event.source !== frame) return null
  const m = event.data as { type?: unknown; target?: unknown; id?: unknown } | null
  if (!m || typeof m !== 'object' || m.type !== 'open') return null
  if (m.target === 'review') return { target: 'review' }
  if (m.target === 'task' && typeof m.id === 'string' && taskIds.includes(m.id)) return { target: 'task', id: m.id }
  return null
}
