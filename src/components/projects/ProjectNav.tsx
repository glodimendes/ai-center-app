import { useState } from 'react'
import { ChevronDown, ChevronRight, LayoutGrid } from 'lucide-react'
import type { ProjectDashboard } from '@shared/dashboard'
import { api } from '@/lib/api'
import { act, useStore } from '@/store/app'
import { groupProjects, projectArea, togglePin } from '@/lib/projects'
import { projectTasks } from '@/lib/dashboard'
import { areaColor } from '@/lib/areaColor'
import { cx } from '@/lib/util'
import { Popover } from '@/components/ui'

type RowClass = (on: boolean, rail: boolean) => string

const COLLAPSED_KEY = 'projects-nav'

export function pinProject(id: string) {
  const s = useStore.getState().state!
  void act(api.saveSettings({ pinnedProjects: togglePin(s.settings.pinnedProjects, id) }))
}

/** The sidebar's Projects group, also shown as the menu of the icon rail. */
export function ProjectGroup({ rowClass, menu, onPick }: { rowClass: RowClass; menu?: boolean; onPick?: () => void }) {
  const list = useStore((st) => st.projects)
  const pins = useStore((st) => st.state!.settings.pinnedProjects)
  const [open, setOpen] = useState(() => {
    try {
      return localStorage.getItem(COLLAPSED_KEY) !== 'closed'
    } catch {
      return true
    }
  })
  const [archive, setArchive] = useState(false)
  const toggle = () => {
    setOpen(!open)
    try {
      localStorage.setItem(COLLAPSED_KEY, open ? 'closed' : 'open')
    } catch {
      /* per-device convenience only */
    }
  }
  if (!list?.projects.length) return null
  const { listed, archived } = groupProjects(list.projects, pins)
  const shown = open || !!menu
  return (
    <>
      <div className="flex items-center gap-1 px-2.5 pt-3.5 pb-1 text-[11px] font-semibold text-muted">
        <span className="flex-1">Projects</span>
        {!menu && (
          <button onClick={toggle} aria-expanded={open} aria-label={`${open ? 'Collapse' : 'Expand'} Projects`} className="hit rounded text-faint hover:text-ink">
            {open ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
          </button>
        )}
      </div>
      {shown && listed.map((p) => <Row key={p.id} project={p} rowClass={rowClass} onPick={onPick} />)}
      {shown && archived.length > 0 && (
        <>
          <button onClick={() => setArchive(!archive)} aria-expanded={archive} className={cx(rowClass(false, false), 'text-muted! text-[12.5px]')}>
            <span className="w-[15px] grid place-items-center">{archive ? <ChevronDown size={12} /> : <ChevronRight size={12} />}</span>
            <span className="flex-1 truncate">Archived ({archived.length})</span>
          </button>
          {archive && archived.map((p) => <Row key={p.id} project={p} rowClass={rowClass} onPick={onPick} />)}
        </>
      )}
    </>
  )
}

function Row({ project, rowClass, onPick }: { project: ProjectDashboard; rowClass: RowClass; onPick?: () => void }) {
  const s = useStore((st) => st.state)!
  const on = useStore((st) => st.view === 'projects' && st.projectId === project.id)
  const [context, setContext] = useState(false)
  const muted = project.status !== 'active'
  const color = areaColor(s, projectArea(s, project) ?? '')
  const count = muted ? 0 : projectTasks(s.vault.tasks, project).length
  const pinned = s.settings.pinnedProjects?.includes(project.id)
  const note = [muted && project.status, pinned && 'pinned'].filter(Boolean).join(', ')
  return (
    <div className="relative">
      <button
        onClick={() => {
          useStore.getState().openProject(project.id)
          onPick?.()
        }}
        onContextMenu={(e) => {
          e.preventDefault()
          setContext(true)
        }}
        aria-current={on ? 'page' : undefined}
        title={note ? `${project.label} · ${note}` : project.label}
        className={cx(rowClass(on, false), muted && !on && 'text-faint!')}
      >
        <span className="w-[15px] grid place-items-center shrink-0">
          <span className={cx('size-2 rounded-full', on && 'ring-[1.5px] ring-white')} style={muted ? { boxShadow: `inset 0 0 0 1.5px ${color}` } : { background: color }} />
        </span>
        <span className="flex-1 min-w-0 truncate">{project.label}</span>
        {project.status === 'paused' ? <span className={cx('text-[10.5px]', on ? 'text-white' : 'text-faint')}>Paused</span> : count > 0 && <span className={cx('text-[11px] tabular-nums', on ? 'text-white' : 'text-muted')}>{count}</span>}
      </button>
      {context && (
        <Popover onClose={() => setContext(false)} className="w-44">
          <button
            autoFocus
            onClick={() => {
              setContext(false)
              pinProject(project.id)
            }}
            className="w-full px-2.5 min-h-7 rounded-md text-left text-[12.5px] hover:bg-hover"
          >
            {pinned ? 'Unpin project' : 'Pin project'}
          </button>
        </Popover>
      )}
    </div>
  )
}

/** At the icon rail's width, Projects is one icon that opens the group as a menu. */
export function RailProjects({ rowClass }: { rowClass: RowClass }) {
  const on = useStore((st) => st.view === 'projects')
  const [open, setOpen] = useState(false)
  const any = useStore((st) => !!st.projects?.projects.length)
  if (!any) return null
  return (
    <div className="relative pt-2.5">
      <button onClick={() => setOpen(!open)} title="Projects" aria-label="Projects" aria-haspopup="menu" aria-expanded={open} className={rowClass(on, true)}>
        <LayoutGrid size={15} />
      </button>
      {open && (
        <Popover onClose={() => setOpen(false)} className="w-60">
          <ProjectGroup menu rowClass={rowClass} onPick={() => setOpen(false)} />
        </Popover>
      )}
    </div>
  )
}
