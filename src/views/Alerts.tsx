import { areaColor } from '@/lib/areaColor'
import { useMemo, useState } from 'react'
import { AlertTriangle, CalendarClock, CheckCircle2, ChevronDown, ChevronRight, Gauge, Hourglass, ShieldAlert, Timer } from 'lucide-react'
import type { PlanWarning, Task } from '@shared/types'
import { addDays, isoDate } from '@shared/time'
import { api } from '@/lib/api'
import { act, useStore } from '@/store/app'
import { categoryOf, cx } from '@/lib/util'
import { Button, Dot, Empty, Header, MoreMenu } from '@/components/ui'
import { inline } from '@/lib/markdown'
import { alertSummary } from '@/lib/taskMeta'
import { readableDates, shortDay } from '@shared/tokens'

// Planner warnings as a worklist: one row per task (all its problems listed), grouped by the
// most serious one, with the fixes next to it.

type Group = 'overdue' | 'risk' | 'stale' | 'unscheduled' | 'budget' | 'conflict' | 'training'

const GROUPS: { key: Group; title: string; hint: string; icon: typeof AlertTriangle; tone: string }[] = [
  { key: 'overdue', title: 'Overdue', hint: 'Past the deadline. Move the deadline, finish it, or drop it.', icon: ShieldAlert, tone: 'text-danger' },
  { key: 'risk', title: "Won't make the deadline", hint: "The plan can't finish these in time. Lower the estimate, move the deadline, or raise the priority.", icon: AlertTriangle, tone: 'text-danger' },
  { key: 'stale', title: 'Stale', hint: 'Long overdue, so they are planned last. Reschedule or drop them.', icon: Hourglass, tone: 'text-warn' },
  { key: 'unscheduled', title: "Doesn't fit", hint: 'No room in the planning horizon. Lower the estimate, split the task, or free up time.', icon: Timer, tone: 'text-warn' },
  { key: 'budget', title: 'Weekly budgets', hint: 'Areas behind their weekly target or over their cap (Settings → Areas).', icon: Gauge, tone: 'text-warn' },
  { key: 'conflict', title: 'Calendar conflicts', hint: 'A planned block now clashes with a calendar event; its tasks were moved.', icon: CalendarClock, tone: 'text-warn' },
  { key: 'training', title: 'Other', hint: 'Other planner notes.', icon: AlertTriangle, tone: 'text-warn' }
]
const RANK: Group[] = ['overdue', 'risk', 'stale', 'unscheduled']

function groupOf(w: PlanWarning): Group {
  if (w.kind === 'deadline') return w.level ?? 'risk'
  if (w.kind === 'stale' || w.kind === 'unscheduled' || w.kind === 'conflict') return w.kind
  if (w.kind === 'budget-behind' || w.kind === 'budget-over') return 'budget'
  return 'training'
}

export interface AlertItem {
  group: Group
  task?: Task
  warnings: PlanWarning[]
}

/** Task warnings merged per task (most serious group first), plus the others as they are. */
export function alertItems(warnings: PlanWarning[], tasks: Task[]): AlertItem[] {
  const byTask = new Map<string, PlanWarning[]>()
  const out: AlertItem[] = []
  for (const w of warnings) {
    if (w.taskId) byTask.set(w.taskId, [...(byTask.get(w.taskId) ?? []), w])
    else out.push({ group: groupOf(w), warnings: [w] })
  }
  for (const [id, ws] of byTask) {
    const task = tasks.find((t) => t.id === id)
    if (!task) continue
    const group = RANK.find((g) => ws.some((w) => groupOf(w) === g)) ?? groupOf(ws[0])
    out.push({ group, task, warnings: ws.sort((a, b) => RANK.indexOf(groupOf(a)) - RANK.indexOf(groupOf(b))) })
  }
  return out
}

export function Alerts() {
  const { state, go, day, openCalendar, selectBlock, openTask } = useStore()
  const s = state!
  const [area, setArea] = useState<string | null>(null)
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())
  const toggle = (k: string) => setCollapsed((c) => (c.has(k) ? new Set([...c].filter((x) => x !== k)) : new Set(c).add(k)))
  const items = useMemo(() => alertItems(s.plan.warnings, s.vault.tasks), [s.plan.warnings, s.vault.tasks])
  const areas = [...new Set(items.map((i) => i.task?.category ?? i.warnings[0].category).filter((c): c is string => Boolean(c)))]
  const shown = items.filter((i) => !area || (i.task?.category ?? i.warnings[0].category) === area)

  const showInPlan = (taskId: string) => {
    const b = s.plan.blocks.find((x) => x.chunks.some((c) => c.taskId === taskId) && new Date(x.end) > new Date())
    if (!b) return
    openCalendar(b.start.slice(0, 10), 'day')
    selectBlock(b.id)
  }
  const now = new Date()
  const due = (task: Task, iso: string | null) => act(api.patchTask(task.id, { due: iso }), iso ? `Deadline moved to ${shortDay(iso, now)}` : 'Deadline removed')
  const inDays = (n: number) => isoDate(addDays(now, n))
  const planned = (taskId: string) => s.plan.blocks.some((b) => b.chunks.some((c) => c.taskId === taskId) && new Date(b.end) > now)

  /** One next step that fits the problem; the rest wait in the row's menu. */
  const steps = (task: Task, group: Group) => {
    const all = [
      { key: 'today', label: 'Move to today', onClick: () => void due(task, inDays(0)) },
      { key: 'tomorrow', label: 'Move to tomorrow', onClick: () => void due(task, inDays(1)) },
      { key: '3d', label: 'Move 3 days out', onClick: () => void due(task, inDays(3)) },
      { key: 'week', label: 'Move 1 week out', onClick: () => void due(task, inDays(7)) },
      { key: 'remove', label: 'Remove deadline', onClick: () => void due(task, null), hidden: !task.due || task.dueFromParent },
      { key: 'done', label: 'Mark done', onClick: () => void act(api.completeTask(task.id), 'Marked done') },
      { key: 'plan', label: 'Show in plan', onClick: () => showInPlan(task.id), hidden: !planned(task.id) },
      { key: 'open', label: 'Open task', onClick: () => openTask(task.id) }
    ]
    const first = group === 'overdue' || group === 'stale' ? 'today' : group === 'risk' || task.due ? 'week' : 'open'
    return { next: all.find((a) => a.key === first)!, rest: all.filter((a) => a.key !== first) }
  }

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      <Header title="Alerts" sub={items.length ? alertSummary(items.map((i) => i.group)) : 'All clear'} />
      <div className="px-7 @max-3xl:px-4 py-2.5 border-b border-line/50">
        <div className="flex flex-wrap gap-1">
          <Chip active={!area} onClick={() => setArea(null)}>
            All areas
          </Chip>
          {areas.map((k) => (
            <Chip key={k} active={area === k} onClick={() => setArea(area === k ? null : k)}>
              <Dot color={areaColor(s, k)} /> {categoryOf(s, k).label}
            </Chip>
          ))}
        </div>
      </div>
      <div className="flex-1 overflow-y-auto">
        <div className="max-w-4xl mx-auto px-7 @max-3xl:px-4 py-5 flex flex-col gap-6">
          {!shown.length && (
            <Empty>
              <CheckCircle2 size={22} className="mx-auto mb-2 text-ok" />
              Nothing needs your attention{area ? ' in this area' : ''}.
            </Empty>
          )}
          {GROUPS.map((g) => {
            const list = shown.filter((i) => i.group === g.key)
            if (!list.length) return null
            const closed = collapsed.has(g.key)
            return (
              <section key={g.key}>
                <button onClick={() => toggle(g.key)} className="w-full flex items-center gap-2 text-left" title={closed ? 'Expand' : 'Collapse'}>
                  {closed ? <ChevronRight size={14} className="text-faint" /> : <ChevronDown size={14} className="text-faint" />}
                  <g.icon size={15} className={g.tone} />
                  <h2 className="text-[14px] font-semibold">{g.title}</h2>
                  <span className="text-[12px] text-faint">{list.length}</span>
                </button>
                {!closed && <p className="text-[12px] text-muted mt-0.5 mb-2 pl-[22px]">{g.hint}</p>}
                {!closed && <div className="mt-2 rounded-lg bg-panel shadow-sm divide-y divide-line">
                  {list.map((item, i) =>
                    item.task ? (
                      <TaskAlert key={item.task.id} item={item} task={item.task} tone={g.tone} steps={steps(item.task, item.group)} onOpen={() => openTask(item.task!.id)} />
                    ) : (
                      <div key={i} className="px-4 py-2.5 flex items-center gap-3">
                        {item.warnings[0].category && <Dot color={areaColor(s, item.warnings[0].category)} />}
                        <span className="flex-1 min-w-0 text-[12.5px]">{readableDates(item.warnings[0].message, now)}</span>
                        {(g.key === 'budget' || g.key === 'training') && <Small onClick={() => go('settings')}>Open Settings</Small>}
                        {g.key === 'conflict' && <Small onClick={() => openCalendar(day, 'week')}>Open week</Small>}
                      </div>
                    )
                  )}
                </div>}
              </section>
            )
          })}
        </div>
      </div>
    </div>
  )
}

function TaskAlert({ item, task, tone, steps, onOpen }: {
  item: AlertItem
  task: Task
  tone: string
  steps: { next: { label: string; onClick: () => void }; rest: { label: string; onClick: () => void; hidden?: boolean }[] }
  onOpen: () => void
}) {
  const s = useStore((st) => st.state)!
  const now = new Date()
  return (
    <div className="flex items-start gap-3 px-3 py-2.5">
      <Dot color={areaColor(s, task.category)} className="mt-1.5" />
      <div className="flex-1 min-w-0">
        <button onClick={onOpen} className="block max-w-full text-left text-[13px] break-words hover:underline">{inline(task.title, task.id)}</button>
        <div className="text-[11px] text-faint truncate">{task.section.join(' › ')}</div>
        {item.warnings.map((w, j) => (
          <div key={j} className={cx('text-[12px]', j === 0 ? tone : 'text-muted')}>
            {readableDates(w.detail ?? w.message, now)}
          </div>
        ))}
      </div>
      <Button onClick={steps.next.onClick}>{steps.next.label}</Button>
      <MoreMenu items={steps.rest} />
    </div>
  )
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button onClick={onClick} className={cx('flex items-center gap-1.5 px-2 h-7 rounded-full border text-[11.5px]', active ? 'bg-accent-btn text-white border-accent' : 'border-line text-muted hover:bg-hover')}>
      {children}
    </button>
  )
}

function Small({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button onClick={onClick} className="px-2.5 h-7 rounded-lg text-[12px] text-muted hover:bg-hover hover:text-ink">
      {children}
    </button>
  )
}
