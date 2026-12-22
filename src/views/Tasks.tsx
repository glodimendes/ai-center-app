import { areaColor } from '@/lib/areaColor'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, ChevronDown, ChevronRight, Plus, Sparkles } from 'lucide-react'
import type { Task } from '@shared/types'
import { fmtDuration } from '@shared/time'
import { useStore } from '@/store/app'
import { askerName, categoryOf, cx, relDay } from '@/lib/util'
import { projection } from '@/lib/plan'
import { useSaved } from '@/lib/useSaved'
import { TASK_VIEW_SORTS } from '@/lib/taskSort'
import { TaskTree } from '@/components/TaskRow'
import { TaskBoard } from '@/components/TaskBoard'
import { TaskDetail } from '@/components/TaskDetail'
import type { GroupBy } from '@/lib/taskGroups'
import { QuickAdd } from '@/components/QuickAdd'
import { Button, Dot, Header, Segmented, MoreMenu, inset } from '@/components/ui'
import { EstimateSuggestions } from '@/components/EstimateSuggestions'

export function Tasks() {
  const s = useStore((st) => st.state)!
  const [query, setQuery] = useState('')
  const [cat, setCat] = useState<string | null>(null)
  const [showDone, setShowDone] = useSaved('tasks-show-done', false)
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())
  const [adding, setAdding] = useState<string | null>(null)
  const [suggesting, setSuggesting] = useState(false)
  // View-only: never rewrites the file. Only the tasks inside a heading are ordered; headings keep their nesting and order.
  const [sort, setSort] = useState<string>(() => {
    try {
      const k = localStorage.getItem('tasks-sort')
      return TASK_VIEW_SORTS.some((x) => x.key === k) ? (k as string) : 'file'
    } catch {
      return 'file'
    }
  })
  const pickSort = (k: string) => {
    setSort(k)
    try {
      localStorage.setItem('tasks-sort', k)
    } catch {
      /* per-device convenience only */
    }
  }
  const cmp = TASK_VIEW_SORTS.find((x) => x.key === sort)?.cmp(s)
  const [layout, setLayout] = useState<'list' | GroupBy>(() => {
    try {
      const k = localStorage.getItem('tasks-layout')
      return k === 'status' || k === 'priority' || k === 'area' ? k : 'list'
    } catch {
      return 'list'
    }
  })
  const pickLayout = (k: 'list' | GroupBy) => {
    setLayout(k)
    try {
      localStorage.setItem('tasks-layout', k)
    } catch {
      /* per-device convenience only */
    }
  }
  const byId = useMemo(() => new Map(s.vault.tasks.map((t) => [t.id, t])), [s.vault.tasks])
  const { taskId, selectTask } = useStore()
  // Ids carry the title, so a renamed task is followed by its line (the task count tells a rename from a deletion).
  const picked = useRef<{ file: string; line: number; count: number }>(undefined)
  const selected = taskId
    ? byId.get(taskId) ?? (picked.current?.count === s.vault.tasks.length ? s.vault.tasks.find((t) => t.file === picked.current!.file && t.line === picked.current!.line) : undefined)
    : undefined
  if (selected) picked.current = { file: selected.file, line: selected.line, count: s.vault.tasks.length }
  useEffect(() => {
    if (selected && selected.id !== taskId) selectTask(selected.id)
  }, [selected, taskId, selectTask])

  const matches = (t: Task): boolean => {
    if (!showDone && t.done) return false
    if (cat && t.category !== cat) return false
    if (!query) return true
    const q = query.toLowerCase()
    return t.title.toLowerCase().includes(q) || t.childIds.some((id) => byId.get(id) && matches(byId.get(id)!))
  }

  const open = s.vault.tasks.filter((t) => !t.done)
  const openIds = new Set(open.map((t) => t.id))
  const noEstimate = open.filter((t) => !t.estimateMin && !t.childIds.some((id) => openIds.has(id))).length
  const totalMin = (ts: Task[]) => ts.reduce((a, t) => a + (t.childIds.length ? 0 : t.estimateMin ?? categoryOf(s, t.category).defaultEstimateMinutes), 0)

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      <Header title="Tasks" sub={`${open.length} open · ${fmtDuration(totalMin(open))} estimated`}>
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search…"
          className="h-8 w-52 @max-4xl:w-36 @max-2xl:w-28 px-3 rounded-lg bg-sunken text-[12.5px] outline-none placeholder:text-faint"
        />
        {noEstimate > 0 && (
          <Button kind="ghost" onClick={() => setSuggesting(true)} label={`Suggest ${noEstimate} estimates`} title={`${askerName(s.settings.askEngine)} suggests estimates for ${noEstimate} open tasks without one; you pick which to keep`}>
            <Sparkles size={13} className="text-accent" />
          </Button>
        )}
        <MoreMenu items={[{ label: showDone ? 'Hide done tasks' : 'Show done tasks', icon: <Check size={14} />, onClick: () => setShowDone(!showDone) }]} />
      </Header>
      <div className="px-7 @max-3xl:px-4 py-2.5 border-b border-line/50 flex gap-1.5 flex-wrap">
        <button onClick={() => setCat(null)} className={cx('px-3 h-7 rounded-full text-[12px]', !cat ? 'bg-accent text-white' : 'bg-sunken text-muted hover:text-ink')}>
          All
        </button>
        {s.vault.preferences.categories.map((c) => {
          const n = open.filter((t) => t.category === c.key).length
          if (!n) return null
          return (
            <button
              key={c.key}
              onClick={() => setCat(cat === c.key ? null : c.key)}
              className={cx('px-3 h-7 rounded-full text-[12px] flex items-center gap-1.5', cat === c.key ? 'bg-accent-soft text-accent font-medium' : 'bg-sunken text-muted hover:text-ink')}
            >
              <Dot color={areaColor(s, c.key)} /> {c.label} <span className="text-faint">{n}</span>
            </button>
          )
        })}
        <Segmented label="Layout" className="ml-auto" value={layout === 'list' ? 'list' : 'board'} onChange={(k) => pickLayout(k === 'list' ? 'list' : layout === 'list' ? 'status' : layout)}
          options={[{ key: 'list', label: 'List' }, { key: 'board', label: 'Board' }]} />
        {layout === 'list' ? (
          <label className="flex items-center gap-1.5 text-[12px] text-faint" title="Orders the tasks inside each heading. Headings and the file stay as they are.">
            Sort
            <select value={sort} onChange={(e) => pickSort(e.target.value)} className="h-7 px-2 rounded-lg bg-sunken text-[12px] text-ink outline-none">
              <option value="file">As in the file</option>
              {TASK_VIEW_SORTS.filter((x) => x.key !== 'file').map((x) => (
                <option key={x.key} value={x.key}>
                  {x.label}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <label className="flex items-center gap-1.5 text-[12px] text-faint">
            Group by
            <select value={layout} onChange={(e) => pickLayout(e.target.value as GroupBy)} className="h-7 px-2 rounded-lg bg-sunken text-[12px] text-ink outline-none">
              <option value="status">Status</option>
              <option value="priority">Priority</option>
              <option value="area">Area</option>
            </select>
          </label>
        )}
      </div>
      <div className="flex-1 min-h-0 flex relative">
      {layout !== 'list' ? (
        <TaskBoard by={layout} showDone={showDone} tasks={s.vault.tasks.filter((t) => (!cat || t.category === cat) && (!query || t.title.toLowerCase().includes(query.toLowerCase())))} />
      ) : (
      <div className="flex-1 min-w-0 overflow-y-auto">
        <div className="max-w-4xl mx-auto px-5 @max-3xl:px-2 py-4">
          <QuickAdd />
          {s.vault.sections.map((sec) => {
            const key = sec.path.join('>')
            const roots = sec.taskIds.map((id) => byId.get(id)!).filter((t) => t && matches(t))
            if (cmp) roots.sort(cmp) // stable: ties keep their file order
            if (!roots.length && (query || cat)) return null
            // a collapsed parent heading hides its sub-headings too
            if ([...collapsed].some((k) => key.startsWith(k + '>'))) return null
            const isCollapsed = collapsed.has(key)
            const depth = sec.path.length - 1
            const c = categoryOf(s, sec.category)
            return (
              <section key={key} className="mt-4" style={{ marginLeft: depth * 14 }}>
                <div className="group flex items-center gap-1.5 py-1">
                  <button
                    onClick={() => {
                      const n = new Set(collapsed)
                      if (n.has(key)) n.delete(key)
                      else n.add(key)
                      setCollapsed(n)
                    }}
                    className="flex items-center gap-1.5 text-left"
                  >
                    {isCollapsed ? <ChevronRight size={13} className="text-faint" /> : <ChevronDown size={13} className="text-faint" />}
                    <span className={cx('font-semibold', depth ? 'text-[12.5px]' : 'text-[13.5px]')}>{sec.path[sec.path.length - 1]}</span>
                  </button>
                  <Dot color={areaColor(s, c.key)} className="ml-1" />
                  <span className="text-[11px] text-faint">{roots.filter((t) => !t.done).length || ''}</span>
                  <Eta tasks={s.vault.tasks.filter((t) => t.section.join('>') === key || t.section.join('>').startsWith(key + '>'))} />
                  <button onClick={() => setAdding(key)} className="ml-1 text-faint hover:text-ink opacity-0 group-hover:opacity-100" title="Add task here">
                    <Plus size={13} />
                  </button>
                </div>
                {!isCollapsed && (roots.length > 0 || adding === key) && (
                  // rows sit square in the group so the hairlines run straight
                  <div className={cx(inset, 'overflow-hidden divide-y divide-line *:rounded-none')}>
                    {roots.map((t) => (
                      <TaskTree key={t.id} task={t} showDone={showDone} reorderable={sort === 'file'} />
                    ))}
                    {adding === key && <QuickAdd section={sec.path} autoFocus placeholder={`Add to ${sec.path.join(' › ')}…`} onDone={() => setAdding(null)} />}
                  </div>
                )}
              </section>
            )
          })}
        </div>
      </div>
      )}
      {selected && <TaskDetail key={selected.id} task={selected} />}
      </div>
      {suggesting && <EstimateSuggestions onClose={() => setSuggesting(false)} />}
    </div>
  )
}

/** A heading's projected finish from the current plan, and what won't make it. */
function Eta({ tasks }: { tasks: Task[] }) {
  const s = useStore((st) => st.state)!
  const p = projection(s, tasks)
  if (!p.open) return null
  return (
    <>
      {p.late > 0 && <span className="ml-1 text-[11px] text-warn">{p.late} late</span>}
      <span className="ml-1 flex flex-wrap items-center gap-x-1.5 text-[11px] text-faint opacity-0 group-hover:opacity-100 transition-opacity" title="When the last planned task under this heading finishes, in the current plan">
        {p.finish && <span>→ {relDay(p.finish.slice(0, 10))}</span>}
        {p.unplanned > 0 && <span>{p.unplanned} not planned</span>}
      </span>
    </>
  )
}
