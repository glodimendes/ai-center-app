import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import type { DashboardList, DashboardWidget, ProjectDashboard } from '@shared/dashboard'
import { dueText, isOverdue } from '@shared/deadline'
import { fmtDuration } from '@shared/time'
import { PROJECTS_DIR, dashboardFile, dashboardPageFile } from '@shared/paths'
import { act, useStore } from '@/store/app'
import { api } from '@/lib/api'
import { deadlines, nextActions, progress, projectProposals, projectTasks, weeklyMinutes } from '@/lib/dashboard'
import { categoryOf, cx } from '@/lib/util'
import { Button, Header, Segmented } from '@/components/ui'
import { DashboardFrame } from '@/components/DashboardFrame'
import { pageShown, type PageFailure } from '@/lib/dashboardPage'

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
        {list?.projects.map((p) => <Project key={p.id} project={p} asOf={when(list.readAt)} readAt={list.readAt} />)}
      </div>
    </div>
  )
}

function Project({ project, asOf, readAt }: { project: ProjectDashboard; asOf: string; readAt: string }) {
  const s = useStore((st) => st.state)!
  const [show, setShow] = useState<'page' | 'widgets'>('page')
  const page = project.page?.status === 'ok' ? project.page.html : undefined
  // The page that didn't load or stopped; a changed file gets another try, and so does picking Page again.
  const [failed, setFailed] = useState<PageFailure>()
  const { broken, framed, line: failedLine } = pageShown(dashboardPageFile(project.id), page, show, failed)
  const area = project.area ? categoryOf(s, project.area).label : undefined
  const empty = !projectTasks(s.vault.tasks, project).length
  const none = `No open tasks under a heading for “${project.label}”${area ? ` in ${area}` : ''}.`
  const line = (text: string) => <p className="py-1 text-muted break-words">{text}</p>
  const box = (w: DashboardWidget, title: string, body: ReactNode) => (
    <div key={w}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h3 className="text-[12px] font-semibold uppercase tracking-wide text-faint">{title}</h3>
        <span className="text-xs text-faint">data as of {asOf}</span>
      </div>
      {body}
    </div>
  )
  const widget = (w: DashboardWidget) => {
    if (w === 'results')
      return box(w, 'Latest results', !project.results.length ? line('No results for this project.') : (
        <ul>
          {project.results.map((r) => (
            <li key={r.path} className="flex items-start gap-3 border-t border-line py-1.5">
              <span className="min-w-0 flex-1 break-words">{r.title}</span>
              <span className="shrink-0 text-xs text-muted">{r.source} · {r.created.slice(0, 10)}</span>
            </li>
          ))}
        </ul>
      ))
    if (w === 'progress') {
      const { done, total } = progress(s.vault.tasks, project, project.archived)
      return box(w, 'Progress', (
        <>
          {line(total ? `${done} of ${total} tasks checked` : 'No tasks to count.')}
          {total > 0 && <progress className="block w-full h-1.5 accent-accent-btn" value={done} max={total} aria-label="Tasks checked" />}
          {!project.archived && <p className="text-xs text-warn">The task archive can't be read, so archived tasks aren't counted.</p>}
        </>
      ))
    }
    if (w === 'time') {
      const weeks = weeklyMinutes(s.vault.weeks, s.vault.tasks, project, project.timeIds)
      return box(w, 'Logged time', !weeks.some((x) => x.minutes) ? line('No time logged this week or the 4 weeks before.') : (
        <ul>
          {weeks.map((x, i) => (
            <li key={x.monday} className="flex items-start gap-3 border-t border-line py-1.5">
              <span className="min-w-0 flex-1">{i ? `Week of ${x.monday}` : 'This week'}</span>
              <span className="shrink-0 text-muted">{fmtDuration(x.minutes)}</span>
            </li>
          ))}
        </ul>
      ))
    }
    if (w === 'proposals') {
      const list = projectProposals(s.feed.proposals, s.vault.sections, project)
      return box(w, 'Proposed tasks', !list.length ? line('No proposed tasks waiting for this project.') : (
        <>
          <ul>
            {list.slice(0, LIMIT).map((p) => (
              <li key={p.id} className="flex items-start gap-3 border-t border-line py-1.5">
                <span className="min-w-0 flex-1 break-words">{p.text}</span>
                <span className="shrink-0 text-xs text-muted">{p.source} · {p.createdAt.slice(0, 10)}</span>
              </li>
            ))}
          </ul>
          <p className="text-xs text-faint">{list.length > LIMIT ? `${list.length - LIMIT} more. ` : ''}Accept or clear them on Home.</p>
        </>
      ))
    }
    const next = w === 'next-actions'
    const tasks = next ? nextActions(s, project) : deadlines(s.vault.tasks, project)
    return box(w, next ? 'Next actions' : 'Deadlines', !tasks.length ? line(empty ? none : next ? 'Nothing to do now.' : 'No deadlines.') : (
      <>
        <ul>
          {tasks.slice(0, LIMIT).map((t) => (
            <li key={t.id} className="flex items-start gap-3 border-t border-line py-1.5">
              <span className="min-w-0 flex-1 break-words">{t.title}</span>
              {t.due && !next && <span className={cx('shrink-0 text-xs', isOverdue(t) ? 'text-danger' : 'text-muted')}>{isOverdue(t) ? 'Overdue · ' : ''}{dueText(t)}</span>}
            </li>
          ))}
        </ul>
        {tasks.length > LIMIT && <p className="text-xs text-faint">{tasks.length - LIMIT} more in Tasks.</p>}
      </>
    ))
  }
  return (
    <section className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <h2 className="text-[15px] font-semibold break-words min-w-0">{project.label} <span className="text-[12px] font-normal text-faint">{area}</span></h2>
        {page !== undefined && <Segmented label={`${project.label} view`} value={broken ? 'widgets' : show} options={[{ key: 'page', label: 'Page' }, { key: 'widgets', label: 'Widgets' }]} onChange={(v) => { setFailed(undefined); setShow(v) }} />}
      </div>
      {project.page?.status === 'invalid' && (
        <p role="alert" className="rounded-lg bg-warn-soft text-warn px-4 py-3 break-words">
          {dashboardPageFile(project.id)} isn't shown, so these are the widgets. {project.page.reason}
        </p>
      )}
      {failedLine && (
        <p role="alert" className="rounded-lg bg-warn-soft text-warn px-4 py-3 break-words">
          {failedLine}
        </p>
      )}
      {project.problem && (
        <p role="alert" className="rounded-lg bg-warn-soft text-warn px-4 py-3 break-words">
          {dashboardFile(project.id)} isn't used, so this is the default. {project.problem}
        </p>
      )}
      {project.headingProblems?.map((line) => (
        <p key={line} role="alert" className="rounded-lg bg-warn-soft text-warn px-4 py-3 break-words">{line}</p>
      ))}
      {framed !== undefined ? (
        <>
          {/* Outside the page and stuck above it: nothing the page draws can pass for the app's own. */}
          <p className="sticky -top-4 z-10 bg-bg py-1 text-xs text-faint break-words">
            Your own page: <code>{dashboardPageFile(project.id)}</code>. Nothing here can approve, send or change anything. · data as of {asOf}
          </p>
          <DashboardFrame key={framed} project={project} html={framed} readAt={readAt} onFail={(why) => setFailed((f) => (f?.page === framed ? f : { page: framed, why }))} />
        </>
      ) : (
        project.widgets.map(widget)
      )}
    </section>
  )
}
