import { areaColor } from '@/lib/areaColor'
import { useMemo, useState } from 'react'
import { SlidersHorizontal } from 'lucide-react'
import { isOverdue } from '@shared/deadline'
import { fmtDuration, isoDate } from '@shared/time'
import type { AppState } from '@shared/api'
import type { Task } from '@shared/types'
import { useStore } from '@/store/app'
import { blockMinutes, logFor } from '@/lib/plan'
import { SORTS } from '@/lib/taskSort'
import { categoryOf, cx } from '@/lib/util'
import { TaskRow } from './TaskRow'
import { QuickAdd } from './QuickAdd'
import { Dot } from './ui'

const LATER_SHOWN = 12

/** The calendar's task list: drag a task onto a time to block it. */
export function TaskPane({ day }: { day: string }) {
  const s = useStore((st) => st.state)!
  const selectBlock = useStore((st) => st.selectBlock)
  const [view, setView] = useTaskView()
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [allLater, setAllLater] = useState(false)
  // Sort and filters stay tucked away until used; an active filter keeps them visible so it can't be forgotten.
  const filtersActive = view.areas.length > 0 || view.show !== 'all'
  const showFilters = filtersOpen || filtersActive
  const filter = view.q

  const dayBlocks = s.plan.blocks.filter((b) => b.start.slice(0, 10) === day && b.kind !== 'break')
  const plannedByCat = new Map<string, number>()
  for (const b of dayBlocks) plannedByCat.set(b.category, (plannedByCat.get(b.category) ?? 0) + blockMinutes(b))
  const toLog = day <= isoDate(new Date()) ? dayBlocks.filter((b) => new Date(b.end) < new Date() && !logFor(s, b) && (b.chunks.length || b.kind !== 'topup')) : []

  const ordered = useMemo(() => {
    const open = s.vault.tasks.filter((t) => !t.done && !t.childIds.some((id) => s.vault.tasks.find((c) => c.id === id && !c.done)))
    const q = filter.toLowerCase()
    const show = SHOW.find((x) => x.key === view.show)!.test
    return open
      .filter((t) => !q || t.title.toLowerCase().includes(q) || t.section.join(' ').toLowerCase().includes(q))
      .filter((t) => !view.areas.length || view.areas.includes(t.category))
      .filter((t) => show(t, s))
      .sort(SORTS.find((x) => x.key === view.sort)!.cmp(s))
  }, [s, filter, view])
  // On this day: in the order of their first block that day.
  const firstStart = (id: string) => dayBlocks.filter((b) => b.chunks.some((c) => c.taskId === id)).map((b) => b.start).sort()[0]
  const onDay = ordered.filter((t) => firstStart(t.id)).sort((a, b) => firstStart(a.id).localeCompare(firstStart(b.id)))
  const later = ordered.filter((t) => !firstStart(t.id))
  const usedAreas = [...new Set(s.vault.tasks.filter((t) => !t.done).map((t) => t.category))]

  return (
    <div className="flex flex-col min-h-0 flex-1">
      {plannedByCat.size > 0 && (
        <div className="px-4 pb-2 flex flex-wrap gap-x-3 gap-y-1">
          {[...plannedByCat].map(([k, m]) => (
            <span key={k} className="flex items-center gap-1.5 text-[11.5px] text-muted">
              <Dot color={areaColor(s, k)} /> {categoryOf(s, k).label} {fmtDuration(m)}
            </span>
          ))}
        </div>
      )}
      {toLog.length > 0 && (
        <button onClick={() => selectBlock(toLog[0].id)} className="mx-3 mb-2 px-3 py-2 rounded-md bg-accent-soft text-[12px] text-left">
          <span className="font-medium text-accent">
            {toLog.length} block{toLog.length > 1 ? 's' : ''} to log
          </span>
          <span className="text-muted">: record how long you actually spent</span>
        </button>
      )}
      <div className="px-3 pb-2 flex flex-col gap-1.5">
        <div className="flex gap-1.5">
          <input value={filter} onChange={(e) => setView({ q: e.target.value })} placeholder="Search tasks…" className="flex-1 min-w-0 h-8 px-3 rounded-lg bg-sunken text-[12.5px] outline-none placeholder:text-faint" />
          <button onClick={() => setFiltersOpen(!filtersOpen)} title="Sort and filter" className={cx('relative shrink-0 w-8 h-8 grid place-items-center rounded-lg', showFilters ? 'bg-sunken text-ink' : 'text-faint hover:bg-hover')}>
            <SlidersHorizontal size={14} />
            {filtersActive && <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-accent" />}
          </button>
        </div>
        {showFilters && (
          <>
            <div className="flex gap-1.5 text-[11.5px]">
              <label className="flex-1 flex items-center gap-1 text-faint">
                Sort
                <select value={view.sort} onChange={(e) => setView({ sort: e.target.value })} className="flex-1 min-w-0 h-6 rounded border border-line bg-bg text-ink">
                  {SORTS.map((x) => (
                    <option key={x.key} value={x.key}>
                      {x.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex-1 flex items-center gap-1 text-faint">
                Show
                <select value={view.show} onChange={(e) => setView({ show: e.target.value })} className="flex-1 min-w-0 h-6 rounded border border-line bg-bg text-ink">
                  {SHOW.map((x) => (
                    <option key={x.key} value={x.key}>
                      {x.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <div className="flex flex-wrap gap-1">
              {usedAreas.map((k) => {
                const on = view.areas.includes(k)
                return (
                  <button
                    key={k}
                    onClick={() => setView({ areas: on ? view.areas.filter((x) => x !== k) : [...view.areas, k] })}
                    className={cx('flex items-center gap-1 px-1.5 h-5 rounded-full border text-[10.5px]', on ? 'border-accent bg-accent-soft text-ink' : 'border-line text-muted hover:bg-hover')}
                  >
                    <Dot color={areaColor(s, k)} /> {categoryOf(s, k).label}
                  </button>
                )
              })}
              {(view.areas.length > 0 || view.show !== 'all' || view.q) && (
                <button onClick={() => setView({ areas: [], show: 'all', q: '' })} className="px-1.5 h-5 text-[10.5px] text-accent">
                  Clear
                </button>
              )}
            </div>
          </>
        )}
      </div>
      <div className="flex-1 overflow-y-auto overflow-x-hidden px-2 pb-4">
        <QuickAdd />
        {onDay.length > 0 && <h3 className="px-2 pt-3 pb-1 text-[12px] text-faint">On this day</h3>}
        {onDay.map((t) => (
          <TaskRow key={t.id} task={t} draggable showSection skipRepeats />
        ))}
        <h3 className="px-2 pt-3 pb-1 text-[12px] text-faint">{onDay.length ? 'Other tasks' : 'Tasks'}</h3>
        {!ordered.length && <div className="px-2 py-2 text-[12px] text-faint">No tasks match.</div>}
        {(allLater || filter ? later : later.slice(0, LATER_SHOWN)).map((t) => (
          <TaskRow key={t.id} task={t} draggable showSection skipRepeats />
        ))}
        {!allLater && !filter && later.length > LATER_SHOWN && (
          <button onClick={() => setAllLater(true)} className="w-full px-2 py-2 text-left text-[12px] text-faint hover:text-ink">
            Show {later.length - LATER_SHOWN} more
          </button>
        )}
      </div>
    </div>
  )
}

const SHOW: { key: string; label: string; test: (t: Task, s: AppState) => boolean }[] = [
  { key: 'all', label: 'All open', test: () => true },
  { key: 'planned', label: 'Planned', test: (t, s) => Boolean(s.plan.taskFinish[t.id]) },
  { key: 'unplanned', label: 'Not planned', test: (t, s) => !s.plan.taskFinish[t.id] },
  { key: 'overdue', label: 'Overdue', test: (t) => isOverdue(t) },
  { key: 'due', label: 'With deadline', test: (t) => Boolean(t.due) },
  { key: 'noest', label: 'No estimate', test: (t) => !t.estimateMin },
  { key: 'high', label: 'High or urgent', test: (t) => t.priority === 'high' || t.priority === 'urgent' },
  { key: 'repeat', label: 'Repeating', test: (t) => Boolean(t.repeat) },
  { key: 'postponed', label: 'Postponed', test: (t) => Boolean(t.postponed && t.postponed > isoDate(new Date())) },
  { key: 'alerts', label: 'With alerts', test: (t, s) => s.plan.warnings.some((w) => w.taskId === t.id) }
]

interface TaskView {
  q: string
  sort: string
  show: string
  areas: string[]
}
const VIEW_KEY = 'calendar-task-view'
const DEFAULT_VIEW: TaskView = { q: '', sort: 'due', show: 'all', areas: [] }

/** Sort and filters, remembered on this Mac (search text excluded). */
function useTaskView(): [TaskView, (patch: Partial<TaskView>) => void] {
  const [view, setState] = useState<TaskView>(() => {
    try {
      const v = { ...DEFAULT_VIEW, ...JSON.parse(localStorage.getItem(VIEW_KEY) ?? '{}'), q: '' }
      return SORTS.some((x) => x.key === v.sort) && SHOW.some((x) => x.key === v.show) ? v : DEFAULT_VIEW
    } catch {
      return DEFAULT_VIEW
    }
  })
  const set = (patch: Partial<TaskView>) =>
    setState((v) => {
      const next = { ...v, ...patch }
      try {
        localStorage.setItem(VIEW_KEY, JSON.stringify({ ...next, q: '' }))
      } catch {
        /* per-device convenience only */
      }
      return next
    })
  return [view, set]
}
