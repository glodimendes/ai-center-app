import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, ChevronLeft, ChevronRight, CloudUpload, ListChecks, Moon, PanelLeft, Plus, RefreshCw, Sparkles, X } from 'lucide-react'
import { useSaved } from '@/lib/useSaved'
import { isoDate, isoWeek, parseDate } from '@shared/time'
import type { Block } from '@shared/types'
import { api } from '@/lib/api'
import { act, useStore } from '@/store/app'
import { MODES, dueFlags, rangeDays, rangeTitle, shiftDate, type CalMode, type PlanScope } from '@/lib/calendar'
import { ghostItems, gridItems, moveEvent, pinForTask, pinFromBlock } from '@/lib/plan'
import { cx } from '@/lib/util'
import { TimeGrid } from '@/components/TimeGrid'
import { MonthGrid } from '@/components/MonthGrid'
import { Agenda } from '@/components/Agenda'
import { MiniMonth } from '@/components/MiniMonth'
import { TaskPane } from '@/components/TaskPane'
import { CalendarList } from '@/components/CalendarFilter'
import { BlockPanel } from '@/components/BlockPanel'
import { BudgetBars } from '@/components/BudgetBars'
import { PlanPanel } from '@/components/PlanPanel'
import { SyncDialog } from '@/components/SyncDialog'
import { Shutdown } from '@/components/Shutdown'
import { NewSlot, type SlotDraft } from '@/components/NewSlot'
import { Button, Header, MoreMenu, useEscape } from '@/components/ui'

export function Calendar({ chatBundles }: { chatBundles?: import('@shared/calendar-bundles').CalendarBundle[] }) {
  const { state, day, setDay, calMode, setCalMode, openCalendar, selectedBlockId, selectBlock, go, planOpen, setPlanOpen } = useStore()
  const s = state!
  const [draft, setDraft] = useState<SlotDraft | null>(null)
  const [sync, setSync] = useState(false)
  const [wrapUp, setWrapUp] = useState(false)
  // As in Google Calendar: calendars on the left, tasks in a panel on the right; either can be put away.
  const [sidebar, setSidebar] = useSaved('calendar-sidebar', true)
  const [tasksOpen, setTasksOpen] = useSaved('calendar-tasks', false)
  // Narrow windows: the left pane is a drawer over the calendar.
  const [paneOpen, setPaneOpen] = useState(false)
  const [dragging, setDragging] = useState(false)
  useEscape(() => setPaneOpen(false), paneOpen)
  const [scope, setScope] = useState<PlanScope>('week')
  const [proposed, setProposed] = useState<Block[]>([])
  const manual = s.settings.planning !== 'auto'

  const days = useMemo(() => rangeDays(calMode, day), [calMode, day])
  const { items, allDay } = useMemo(() => {
    const base = gridItems(s, days)
    const chatItems = (chatBundles ?? []).flatMap((bundle) => bundle.changes.flatMap(({ change, before }, index) => {
      if (change.action === 'delete' || change.start.length === 10 || !days.includes(change.start.slice(0, 10))) return []
      return [{
        id: `ghost:chat:${bundle.id}:${index}`,
        title: change.action === 'create' ? change.title : before?.title ?? 'Proposed move',
        start: change.start, end: change.end,
        color: 'var(--color-accent)', look: 'dashed' as const
      }]
    }))
    return { ...base, items: [...base.items, ...ghostItems(s, proposed), ...chatItems] }
  }, [s, days, proposed, chatBundles])
  const flags = useMemo(() => dueFlags(s.vault.tasks, days), [s.vault.tasks, days])
  const today = isoDate(new Date())
  const date = parseDate(day)
  const move = (dir: 1 | -1) => setDay(shiftDate(calMode, day, dir))
  const select = (id: string | null) => {
    if (id?.startsWith('ghost:')) return
    // The details and the planning panel share the right side.
    if (id) setPlanOpen(false)
    selectBlock(id)
  }
  /** A day with no time drawn yet: the next full hour today, else 09:00, for an hour. */
  const draftOn = (d: string) => {
    const hour = d === today ? Math.min(22, new Date().getHours() + 1) : 9
    const at = (h: number) => `${d}T${String(h).padStart(2, '0')}:00:00`
    setDraft({ start: at(hour), end: at(hour + 1) })
  }

  // Events outside the usual fetch window are read when their dates come on screen.
  useEffect(() => {
    void api.viewRange(days[0], days[days.length - 1]).catch(() => {})
  }, [days, s.calendar.connected])

  // Google Calendar's keys.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented) return
      const el = document.activeElement as HTMLElement | null
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)) return
      if (document.querySelector('[data-modal], [data-popover]')) return
      // The docked chat's buttons keep focus: calendar keys must not fire there.
      if (el?.closest('[aria-label="Assistant chat"]')) return
      const mode = MODES.find((m) => m.hotkey === e.key)
      if (mode) setCalMode(mode.key)
      else if (e.key === 't') setDay(today)
      else if (e.key === 'j' || e.key === 'ArrowRight') move(1)
      else if (e.key === 'k' || e.key === 'ArrowLeft') move(-1)
      else if (e.key === 'c') draftOn(day)
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const onMove = async (id: string, start: string, end: string) => {
    if (await moveEvent(s, id, start, end)) return
    const b = s.plan.blocks.find((x) => x.id === id)
    if (b) await act(api.pin(pinFromBlock(b, start, end)))
  }
  const onDropTask = async (taskId: string, start: string) => {
    const pin = pinForTask(s, taskId, start)
    if (pin) await act(api.pin(pin), `Scheduled at ${start.slice(11, 16)}`)
  }

  // The right side holds one thing at a time: planning, a selected slot, or the tasks.
  const tasksShown = tasksOpen && !planOpen && !selectedBlockId
  const toggleTasks = () => {
    setTasksOpen(!tasksShown)
    if (!tasksShown) {
      setPlanOpen(false)
      selectBlock(null)
    }
  }

  const warnings = s.plan.warnings.length
  const rules = (s.plan.ruleDays ?? []).filter((r) => r.day === day).map((r) => r.label)
  const badges: Record<string, string[]> = {}
  for (const r of s.plan.ruleDays ?? []) (badges[r.day] ??= []).push(r.label)
  const sub =
    calMode === 'day'
      ? [date.toLocaleDateString(undefined, { weekday: 'long' }), ...rules].join(' · ')
      : calMode === 'week'
        ? `Week ${isoWeek(date).split('-W')[1]}`
        : undefined

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      <Header title={rangeTitle(calMode, day)} sub={sub}>
        <Button kind={paneOpen ? 'default' : 'ghost'} onClick={() => setPaneOpen(!paneOpen)} className="@4xl:hidden" title="Show calendars">
          <PanelLeft size={14} />
        </Button>
        <span className="hidden @4xl:flex">
          <Button kind="ghost" onClick={() => setSidebar(!sidebar)} title={sidebar ? 'Hide the sidebar' : 'Show the sidebar'}>
            <PanelLeft size={14} />
          </Button>
        </span>
        {!sidebar && (
          <Button onClick={() => draftOn(day)} title="New event or time block (c)">
            <Plus size={14} />
          </Button>
        )}
        <Button onClick={() => setDay(today)}>Today</Button>
        <Button kind="ghost" onClick={() => move(-1)} title="Previous (k)">
          <ChevronLeft size={14} />
        </Button>
        <Button kind="ghost" onClick={() => move(1)} title="Next (j)">
          <ChevronRight size={14} />
        </Button>
        <div className="flex rounded-md border border-line bg-sunken p-0.5 text-[12px] @max-5xl:hidden">
          {MODES.map((m) => (
            <button key={m.key} onClick={() => setCalMode(m.key)} title={`${m.label} (${m.hotkey})`} className={cx('px-2 h-[22px] rounded-md whitespace-nowrap', calMode === m.key ? 'bg-panel text-ink shadow-xs' : 'text-muted hover:bg-hover')}>
              {m.label}
            </button>
          ))}
        </div>
        <select value={calMode} onChange={(e) => setCalMode(e.target.value as CalMode)} className="@5xl:hidden h-7 rounded-md border border-line bg-panel text-[12px]">
          {MODES.map((m) => (
            <option key={m.key} value={m.key}>
              {m.label}
            </option>
          ))}
        </select>
        {warnings > 0 && (
          <Button kind="ghost" onClick={() => go('alerts')} className="text-warn" title="Open Alerts">
            <AlertTriangle size={13} /> {warnings}
          </Button>
        )}
        <Button kind={planOpen ? 'primary' : 'default'} onClick={() => setPlanOpen(!planOpen)} label="Plan" title="Plan on request: your usual way, or say how">
          <Sparkles size={13} />
        </Button>
        <Button kind={tasksShown ? 'primary' : 'default'} onClick={toggleTasks} label="Tasks" title={tasksShown ? 'Close the tasks' : 'Open the tasks beside the calendar'}>
          <ListChecks size={13} />
        </Button>
        {!manual && (
          <Button onClick={() => setSync(true)} disabled={!s.calendar.connected} label="Sync" title={s.calendar.connected ? 'Review and push planned blocks to your calendar' : 'Connect your calendar in Settings'}>
            <CloudUpload size={13} />
          </Button>
        )}
        <MoreMenu
          items={[
            { label: 'Compare with the calendar…', icon: <CloudUpload size={14} />, onClick: () => setSync(true), hidden: !manual || !s.calendar.connected },
            { label: 'Wrap up the day', icon: <Moon size={14} />, onClick: () => setWrapUp(true), hidden: !(calMode === 'day' && day === today) },
            { label: 'Refresh calendar', icon: <RefreshCw size={14} />, onClick: () => void act(api.refreshCalendar()) }
          ]}
        />
      </Header>

      {calMode === 'week' && (
        <div className="border-b border-line/50 px-6 @max-3xl:px-3 py-2.5">
          <BudgetBars week={isoWeek(date)} />
        </div>
      )}

      <div className="relative flex-1 min-h-0 flex">
        {paneOpen && <div className="hidden @max-4xl:block absolute inset-0 z-40 bg-black/20" onMouseDown={() => setPaneOpen(false)} />}
        <section
          className={cx(
            'w-[200px] shrink-0 border-r border-line/50 flex flex-col min-h-0 overflow-y-auto bg-bg',
            '@max-4xl:absolute @max-4xl:inset-y-0 @max-4xl:left-0 @max-4xl:z-50 @max-4xl:w-[min(300px,92%)] @max-4xl:shadow-pop',
            !sidebar && '@4xl:hidden',
            !paneOpen && '@max-4xl:hidden'
          )}
        >
          <div className="px-3 pt-3">
            <Button kind="primary" className="w-full justify-center" onClick={() => draftOn(day)} title="New event or time block (c)">
              <Plus size={14} /> Create
            </Button>
          </div>
          <div className="px-3 py-3 shrink-0">
            <MiniMonth selected={day} range={days} onPick={(d) => openCalendar(d, calMode === 'month' || calMode === 'agenda' ? 'day' : calMode)} />
          </div>
          <CalendarList />
        </section>

        {calMode === 'month' ? (
          <MonthGrid days={days} month={day} items={items} allDay={allDay} flags={flags} selectedId={selectedBlockId} onSelect={select} onOpenDay={(d) => openCalendar(d, 'day')} onCreate={draftOn} />
        ) : calMode === 'agenda' ? (
          <Agenda days={days} items={items} allDay={allDay} flags={flags} selectedId={selectedBlockId} onSelect={select} onOpenDay={(d) => openCalendar(d, 'day')} />
        ) : (
          <TimeGrid
            key={calMode}
            days={days}
            items={items}
            allDay={allDay}
            flags={flags}
            selectedId={selectedBlockId}
            onSelect={select}
            onDayClick={(d) => openCalendar(d, 'day')}
            dayBadges={badges}
            onMove={onMove}
            onCreate={(start, end) => setDraft({ start, end })}
            onDropTask={onDropTask}
            onDropTaskOnBlock={(taskId, blockId) => act(api.addTaskToBlock(blockId, taskId), 'Added to block')}
          />
        )}
        {planOpen ? <PlanPanel scope={scope} setScope={setScope} day={day} onPreview={setProposed} onClose={() => setPlanOpen(false)} /> : <BlockPanel />}
        {tasksShown && (
          // Narrow windows: the panel lies over the calendar, and steps aside while a task is dragged onto it.
          <aside
            onDragStart={() => setDragging(true)}
            onDragEnd={() => setDragging(false)}
            className={cx(
              'w-[272px] shrink-0 border-l border-line flex flex-col min-h-0 bg-panel-side',
              '@max-4xl:absolute @max-4xl:inset-y-0 @max-4xl:right-0 @max-4xl:z-30 @max-4xl:w-[min(320px,92%)] @max-4xl:shadow-pop',
              dragging && '@max-4xl:opacity-0 @max-4xl:pointer-events-none'
            )}
          >
            <div className="flex items-center gap-2 px-4 pt-3 pb-2">
              <h2 className="flex-1 text-[14px] font-semibold">Tasks</h2>
              <Button kind="ghost" onClick={() => setTasksOpen(false)} title="Close">
                <X size={14} />
              </Button>
            </div>
            <TaskPane day={day} />
          </aside>
        )}
      </div>
      {draft && <NewSlot draft={draft} onClose={() => setDraft(null)} />}
      {sync && <SyncDialog day={calMode === 'day' ? day : undefined} onClose={() => setSync(false)} />}
      {wrapUp && <Shutdown onClose={() => setWrapUp(false)} />}
    </div>
  )
}
