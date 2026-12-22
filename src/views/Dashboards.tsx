import { useCallback, useEffect, useRef, useState } from 'react'
import type { DashboardList, DashboardRead, DashboardSpec, DashboardWidget } from '@shared/dashboard'
import { dueText, isOverdue } from '@shared/deadline'
import { DASHBOARDS_DIR, dashboardFile } from '@shared/paths'
import { act, useStore } from '@/store/app'
import { api } from '@/lib/api'
import { deadlines, nextActions, projectTasks } from '@/lib/dashboard'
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
  // Again after every change to the vault. Edits to a spec alone don't announce themselves: Refresh reads them.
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
        {list && !list.projects.length && <p className="text-muted">No dashboards yet. A dashboard is a file of your own in {DASHBOARDS_DIR}/.</p>}
        {list?.projects.map(({ id, read }) => <Project key={id} id={id} read={read} />)}
      </div>
    </div>
  )
}

function Project({ id, read }: { id: string; read: DashboardRead }) {
  if (read.status === 'absent') return null
  if (read.status !== 'ok')
    return (
      <section role="alert" className="rounded-lg bg-warn-soft text-warn px-4 py-3 break-words">
        <h2 className="font-semibold">{dashboardFile(id)} can't be shown</h2>
        <p>{read.status === 'invalid' ? read.reason : 'The name is not a valid project id, or the file leads outside the vault. Nothing was read.'}</p>
      </section>
    )
  return <Widgets spec={read.spec} />
}

function Widgets({ spec }: { spec: DashboardSpec }) {
  const s = useStore((st) => st.state)!
  const area = categoryOf(s, spec.area).label
  const empty = !projectTasks(s.vault.tasks, spec).length
  const later = spec.widgets.filter((w) => w !== 'next-actions' && w !== 'deadlines')
  const widget = (w: DashboardWidget) => {
    if (w !== 'next-actions' && w !== 'deadlines') return null
    const next = w === 'next-actions'
    const tasks = next ? nextActions(s, spec) : deadlines(s.vault.tasks, spec)
    return (
      <div key={w}>
        <h3 className="text-[12px] font-semibold uppercase tracking-wide text-faint">{next ? 'Next actions' : 'Deadlines'}</h3>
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
      <h2 className="text-[15px] font-semibold break-words">{spec.label} <span className="text-[12px] font-normal text-faint">{area}</span></h2>
      {empty ? <p className="text-muted">No open tasks under a heading named “{spec.label}” in {area}.</p> : spec.widgets.map(widget)}
      {later.length > 0 && <p className="text-xs text-faint">Not shown yet: {later.join(', ')}.</p>}
    </section>
  )
}
