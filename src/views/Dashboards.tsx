import { useCallback, useEffect, useRef, useState } from 'react'
import type { DashboardList, DashboardWidget, ProjectDashboard } from '@shared/dashboard'
import { dueText, isOverdue } from '@shared/deadline'
import { fmtDuration } from '@shared/time'
import { PROJECTS_DIR, dashboardFile } from '@shared/paths'
import { act, useStore } from '@/store/app'
import { api } from '@/lib/api'
import { deadlines, loggedMinutes, nextActions, projectTasks } from '@/lib/dashboard'
import { categoryOf, cx } from '@/lib/util'
import { Button, Header } from '@/components/ui'

const LIMIT = 10
const when = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })

// Read-only: task text is shown as written, never as Markdown, and nothing here changes a file.
export function Dashboards() {
  const s = useStore((st) => st.state)!
  const [list, setList] = useState<DashboardList | null>(null)
  const latest = useRef(0)
  const load = useCallback(async () => {
    const call = ++latest.current
    const next = await act(api.dashboards())
    if (next && call === latest.current) setList(next)
  }, [])
  // Again after every change to the vault. Edits to a project file alone don't announce themselves: Refresh reads them.
  useEffect(() => {
    void load()
  }, [load, s.vault])

  const fresh = list && [`Read ${when(list.readAt)}`, list.tasksChangedAt && `task list changed ${when(list.tasksChangedAt)}`].filter(Boolean).join(' · ')
  return (
    <div className="flex-1 min-h-0 flex flex-col">
      <Header title="Project dashboards" sub={fresh}>
        <Button kind="ghost" onClick={() => void load()}>Refresh</Button>
      </Header>
      <div className="flex-1 min-h-0 overflow-y-auto px-7 @max-3xl:px-4 py-4 space-y-6">
        {list && !list.projects.length && <p className="text-muted">No projects yet. Each note directly in {PROJECTS_DIR}/ gets a dashboard.</p>}
        {list?.projects.map((p) => <Project key={p.id} project={p} />)}
      </div>
    </div>
  )
}

function Project({ project }: { project: ProjectDashboard }) {
  const s = useStore((st) => st.state)!
  const area = project.area ? categoryOf(s, project.area).label : undefined
  const empty = !projectTasks(s.vault.tasks, project).length
  const later = project.widgets.filter((w) => w === 'progress' || w === 'proposals')
  const title = (text: string) => <h3 className="text-[12px] font-semibold uppercase tracking-wide text-faint">{text}</h3>
  const widget = (w: DashboardWidget) => {
    if (w === 'results')
      return (
        <div key={w}>
          {title('Latest results')}
          {!project.results.length && <p className="py-1 text-muted">No results for this project.</p>}
          <ul>
            {project.results.map((r) => (
              <li key={r.path} className="flex items-start gap-3 border-t border-line py-1.5">
                <span className="min-w-0 flex-1 break-words">{r.title}</span>
                <span className="shrink-0 text-xs text-muted">{r.source} · {r.created.slice(0, 10)}</span>
              </li>
            ))}
          </ul>
        </div>
      )
    if (w === 'time') {
      const minutes = loggedMinutes(s.vault.weeks, s.vault.tasks, project)
      return (
        <div key={w}>
          {title('Logged time')}
          <p className="py-1 text-muted">{minutes ? `${fmtDuration(minutes)} on this project's tasks` : 'No time logged.'}</p>
        </div>
      )
    }
    if ((w !== 'next-actions' && w !== 'deadlines') || empty) return null
    const next = w === 'next-actions'
    const tasks = next ? nextActions(s, project) : deadlines(s.vault.tasks, project)
    return (
      <div key={w}>
        {title(next ? 'Next actions' : 'Deadlines')}
        {!tasks.length && <p className="py-1 text-muted">{next ? 'Nothing to do now.' : 'No deadlines.'}</p>}
        <ul>
          {tasks.slice(0, LIMIT).map((t) => (
            <li key={t.id} className="flex items-start gap-3 border-t border-line py-1.5">
              <span className="min-w-0 flex-1 break-words">{t.title}</span>
              {t.due && !next && <span className={cx('shrink-0 text-xs', isOverdue(t) ? 'text-danger' : 'text-muted')}>{isOverdue(t) ? 'Overdue · ' : ''}{dueText(t)}</span>}
            </li>
          ))}
        </ul>
        {tasks.length > LIMIT && <p className="text-xs text-faint">{tasks.length - LIMIT} more in Tasks.</p>}
      </div>
    )
  }
  return (
    <section className="space-y-2">
      <h2 className="text-[15px] font-semibold break-words">{project.label} <span className="text-[12px] font-normal text-faint">{area}</span></h2>
      {project.problem && (
        <p role="alert" className="rounded-lg bg-warn-soft text-warn px-4 py-3 break-words">
          {dashboardFile(project.id)} isn't used, so this is the default. {project.problem}
        </p>
      )}
      {empty && <p className="text-muted">No open tasks under a heading for “{project.label}”{area ? ` in ${area}` : ''}.</p>}
      {project.widgets.map(widget)}
      {later.length > 0 && <p className="text-xs text-faint">Not shown yet: {later.join(', ')}.</p>}
    </section>
  )
}
