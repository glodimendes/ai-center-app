import { useState, type ReactNode } from 'react'
import { ChevronDown, ExternalLink, PanelRight, Pin, RefreshCw, ShieldCheck } from 'lucide-react'
import type { DashboardWidget, ProjectDashboard } from '@shared/dashboard'
import { PROJECTS_DIR, dashboardFile, dashboardPageFile, hubFile } from '@shared/paths'
import { dayWords } from '@shared/tokens'
import { isoDate } from '@shared/time'
import { act, useStore } from '@/store/app'
import { api } from '@/lib/api'
import { nextActions, projectProposals, projectTasks } from '@/lib/dashboard'
import { groupProjects, projectArea } from '@/lib/projects'
import { pageShown, type PageFailure } from '@/lib/dashboardPage'
import { areaColor } from '@/lib/areaColor'
import { categoryOf, cx } from '@/lib/util'
import { Button, Empty, Popover, Segmented } from '@/components/ui'
import { DashboardFrame } from '@/components/DashboardFrame'
import { BurnUpCard, Card, EmptyLine, PlannedCard, RunwayCard, WorkedCard } from '@/components/projects/Charts'
import { ProjectGroup, pinProject } from '@/components/projects/ProjectNav'
import { SidePanel, Workspace, openUpComputer } from '@/components/projects/Workspace'

const LIMIT = 8
const clock = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { timeStyle: 'short' })
const menuRow = (on: boolean) => cx('w-full flex items-center gap-2.5 h-[30px] px-2.5 rounded-md text-left shrink-0', on ? 'bg-accent-btn text-white' : 'text-ink hover:bg-hover')

// Read-only except the due date: task text is shown as written, never as Markdown.
export function Projects() {
  const s = useStore((st) => st.state)!
  const list = useStore((st) => st.projects)
  const picked = useStore((st) => st.projectId)
  const [tab, setTab] = useState<'dashboard' | 'workspace'>('dashboard')
  const [panel, setPanel] = useState(false)
  const [menu, setMenu] = useState(false)
  const [show, setShow] = useState<'page' | 'widgets'>('page')
  // The page that didn't load or stopped; a changed file gets another try, and so does picking Page again.
  const [failed, setFailed] = useState<PageFailure>()

  const groups = list && groupProjects(list.projects, s.settings.pinnedProjects)
  const project = list?.projects.find((p) => p.id === picked) ?? groups?.listed[0] ?? groups?.archived[0]
  if (!list) return <div className="flex-1 grid place-items-center text-muted">Reading the projects…</div>
  if (!project) return <div className="flex-1"><Empty>No projects yet. Each note directly in {PROJECTS_DIR}/ is a project.</Empty></div>

  const page = project.page?.status === 'ok' ? project.page.html : undefined
  const { framed, line: failedLine } = pageShown(dashboardPageFile(project.id), page, show, failed)
  const installed = !!list.upComputer
  const dash = tab === 'dashboard'
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="drag-region flex h-(--size-topbar) shrink-0 items-center gap-2.5 border-b border-line bg-window pl-5 pr-3.5 @max-3xl:pl-3.5 @max-3xl:gap-2">
        {/* At the icon rail's width the name would otherwise be nowhere in the workspace. */}
        <div className="no-drag relative hidden min-w-0 @max-3xl:block">
          <button onClick={() => setMenu(!menu)} aria-haspopup="menu" aria-expanded={menu} className="flex h-7 max-w-[170px] items-center gap-2 rounded-md bg-panel pl-2.5 pr-2 font-semibold shadow-xs">
            <span className="size-2 shrink-0 rounded-full" style={{ background: areaColor(s, projectArea(s, project) ?? '') }} />
            <span className="truncate">{project.label}</span>
            <ChevronDown size={12} className="shrink-0" />
          </button>
          {menu && (
            <Popover onClose={() => setMenu(false)} className="w-60">
              <ProjectGroup menu rowClass={menuRow} onPick={() => setMenu(false)} />
            </Popover>
          )}
        </div>
        <div className="no-drag">
          <Segmented label="Project view" value={tab} onChange={setTab} options={[{ key: 'dashboard', label: 'Dashboard' }, { key: 'workspace', label: 'Workspace' }]} />
        </div>
        <span className="flex-1" />
        <div className="toolbar no-drag flex shrink-0 items-center gap-2">
          {dash ? (
            <>
              {page !== undefined && <Segmented label="Dashboard source" value={framed !== undefined ? 'page' : 'widgets'} options={[{ key: 'page', label: 'Own page' }, { key: 'widgets', label: 'Default' }]} onChange={(v) => { setFailed(undefined); setShow(v) }} />}
              <span className="whitespace-nowrap text-[11.5px] text-faint @max-3xl:hidden">Read {clock(list.readAt)}</span>
              <Button kind="ghost" title="Refresh" onClick={() => void act(useStore.getState().loadProjects())}><RefreshCw size={14} /></Button>
            </>
          ) : (
            <>
              {installed && <Button kind="ghost" onClick={openUpComputer} className="@max-3xl:hidden"><ExternalLink size={14} />Open in Up.computer</Button>}
              <Button kind="ghost" title={panel ? 'Hide side panel' : 'Show side panel'} onClick={() => setPanel(!panel)} className={cx(panel && 'bg-sunken!')}><PanelRight size={15} /></Button>
            </>
          )}
        </div>
      </div>
      <div className="relative flex min-h-0 flex-1">
        {dash ? (
          <div className="min-w-0 flex-1 overflow-y-auto">
            <div className="mx-auto max-w-[1080px] px-7 pt-5 pb-8 @max-3xl:p-4">
              <Title key={`title-${project.id}`} project={project} />
              <Problems project={project} failedLine={failedLine} />
              {framed !== undefined ? (
                <div className="rounded-lg bg-panel shadow-sm">
                  {/* Outside the page and stuck above it: nothing the page draws can pass for the app's own. */}
                  <p role="note" className="sticky top-0 z-10 flex min-h-7 items-center gap-2 rounded-t-lg border-b border-line px-3 py-1 text-[11.5px] text-muted" style={{ background: 'var(--page-label)' }}>
                    <ShieldCheck size={13} className="shrink-0" />
                    <span className="min-w-0 break-words">Your own page: <code className="text-ink">{dashboardPageFile(project.id)}</code>. Nothing here can approve, send or change anything.</span>
                  </p>
                  <DashboardFrame key={`${project.id}\0${framed}`} project={project} html={framed} readAt={list.readAt} onFail={(why) => setFailed((f) => (f?.page === framed ? f : { page: framed, why }))} />
                </div>
              ) : (
                <Default key={`default-${project.id}`} project={project} readAt={list.readAt} />
              )}
            </div>
          </div>
        ) : (
          <>
            <Workspace project={project} installed={installed} />
            {panel && <SidePanel key={project.id} project={project} onClose={() => setPanel(false)} />}
          </>
        )}
      </div>
    </div>
  )
}

function Problems({ project, failedLine }: { project: ProjectDashboard; failedLine?: string }) {
  const lines = [
    project.page?.status === 'invalid' && `${dashboardPageFile(project.id)} isn't shown, so this is the default dashboard. ${project.page.reason}`,
    failedLine,
    project.problem && `${dashboardFile(project.id)} isn't used, so this is the default. ${project.problem}`,
    ...(project.headingProblems ?? [])
  ].filter((l): l is string => !!l)
  return (
    <>
      {lines.map((line) => <p key={line} role="alert" className="mb-3 rounded-lg bg-warn-soft px-4 py-3 text-warn break-words">{line}</p>)}
    </>
  )
}

function Title({ project }: { project: ProjectDashboard }) {
  const s = useStore((st) => st.state)!
  const [editing, setEditing] = useState(false)
  const [day, setDay] = useState('')
  const area = projectArea(s, project)
  const pinned = s.settings.pinnedProjects?.includes(project.id)
  const chip = 'inline-flex items-center gap-1.5 text-[11.5px] text-muted'
  // The project whose note couldn't be changed because of a comment.
  const [refused, setRefused] = useState('')
  const openDoc = useStore((st) => st.openDoc)
  const save = (value: string | null) => {
    setEditing(false)
    setRefused('')
    void act(api.setProjectDeadline(project.id, value)).then((written) => written === false && setRefused(project.id))
  }
  return (
    <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1">
      <h1 className="min-w-0 text-[22px] font-bold tracking-tight break-words">{project.label}</h1>
      {area && <span className={chip}><span className="size-2 rounded-full" style={{ background: areaColor(s, area) }} />{categoryOf(s, area).label}</span>}
      {project.status !== 'active' && <span className="rounded-[5px] bg-sunken px-1.5 py-px text-[11.5px] font-semibold text-muted capitalize">{project.status}</span>}
      {project.deadline && <span className={chip}>Due {dayWords(project.deadline, new Date())}</span>}
      <span className="flex-1" />
      <Button kind="ghost" onClick={() => pinProject(project.id)} title={pinned ? 'Unpin project' : 'Pin project'}><Pin size={13} className={cx(pinned && 'fill-current text-accent')} />{pinned ? 'Unpin' : 'Pin'}</Button>
      <div className="relative">
        <Button kind="ghost" onClick={() => (setDay(project.deadline ?? ''), setEditing(!editing))}>{project.deadline ? 'Change due date' : 'Set due date'}</Button>
        {editing && (
          <Popover onClose={() => setEditing(false)} align="right">
            <form className="flex items-center gap-2" onSubmit={(e) => (e.preventDefault(), day && save(day))}>
              <input type="date" autoFocus aria-label="Due date" value={day} onChange={(e) => setDay(e.target.value)} className="h-7 rounded-md bg-sunken px-2" />
              <Button kind="primary" disabled={!day} onClick={() => save(day)}>Set</Button>
            </form>
          </Popover>
        )}
      </div>
      {project.deadline && <Button kind="ghost" onClick={() => save(null)}>Remove due date</Button>}
      {refused === project.id && (
        <p role="alert" className="basis-full flex flex-wrap items-center gap-2 rounded-lg bg-warn-soft px-4 py-2 text-warn">
          This due date shares its line with a comment; change it in the note itself.
          <Button onClick={() => openDoc(hubFile(project.id))}>Open the note</Button>
        </p>
      )}
    </div>
  )
}

/** The default dashboard. A project's dashboard.md may leave parts of it out. */
function Default({ project, readAt }: { project: ProjectDashboard; readAt: string }) {
  const s = useStore((st) => st.state)!
  const has = (w: DashboardWidget) => project.widgets.includes(w)
  const next = nextActions(s, project)
  const open = projectTasks(s.vault.tasks, project)
  const proposals = projectProposals(s.feed.proposals, s.vault.sections, project)
  const review = () => {
    useStore.setState({ view: 'brief' })
    // Once Home is drawn.
    requestAnimationFrame(() => requestAnimationFrame(() => document.getElementById('home-review')?.scrollIntoView({ block: 'start' })))
  }
  const area = project.area ? categoryOf(s, project.area).label : undefined
  const list = (title: string, items: { key: string; text: ReactNode; meta?: ReactNode }[], empty: string, more?: number) => (
    <Card title={title}>
      {!items.length ? <EmptyLine>{empty}</EmptyLine> : (
        <ul className="mt-2">
          {items.map((it) => (
            <li key={it.key} className="flex items-baseline gap-2.5 border-t border-line first:border-t-0 py-1.5">
              <span className="min-w-0 flex-1 break-words">{it.text}</span>
              {it.meta && <span className="whitespace-nowrap text-[11.5px] text-muted">{it.meta}</span>}
            </li>
          ))}
        </ul>
      )}
      {!!more && <p className="text-xs text-faint">{more} more in Tasks.</p>}
    </Card>
  )
  const side = [
    has('next-actions') && <div key="next">{list('Next actions', next.slice(0, LIMIT).map((t) => ({ key: t.id, text: t.title })), open.length ? 'Nothing to do now.' : `No open tasks under a heading for “${project.label}”${area ? ` in ${area}` : ''}.`, Math.max(0, next.length - LIMIT))}</div>,
    has('results') && <div key="results">{list('Latest results', project.results.map((r) => ({ key: r.path, text: r.title, meta: `${r.source} · ${r.created.slice(0, 10)}` })), 'No results for this project.')}</div>
  ].filter(Boolean)
  const habits = [has('time') && <PlannedCard key="planned" project={project} />, has('time') && <WorkedCard key="worked" project={project} />].filter(Boolean)
  return (
    <div className="space-y-4">
      {(has('progress') || side.length > 0) && (
        <div className={cx('grid gap-4 grid-cols-1', has('progress') && side.length > 0 && 'grid-cols-[minmax(0,3fr)_minmax(0,2fr)] @max-3xl:grid-cols-1')}>
          {has('progress') && <BurnUpCard project={project} />}
          {side.length > 0 && <div className="grid content-start gap-4">{side}</div>}
        </div>
      )}
      {has('deadlines') && <RunwayCard project={project} />}
      {habits.length > 0 && <div className="grid grid-cols-2 gap-4 @max-3xl:grid-cols-1">{habits}</div>}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[12px] text-muted">
        {has('proposals') && (proposals.length ? (
          <>
            <span>{proposals.length} proposed task{proposals.length > 1 ? 's' : ''} for this project wait{proposals.length > 1 ? '' : 's'} for Accept.</span>
            <button className="font-medium text-accent" onClick={review}>Review in Home</button>
          </>
        ) : <span>No proposals waiting.</span>)}
        <span className="ml-auto text-faint">Data as of {dayWords(isoDate(new Date(readAt)), new Date())}, {clock(readAt)} · read-only</span>
      </div>
    </div>
  )
}
