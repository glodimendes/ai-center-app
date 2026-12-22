import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { AlertTriangle, ChevronDown, ChevronLeft, ChevronRight, CloudUpload, ListChecks, MoreHorizontal, Moon, Plus, RefreshCw, Sparkles, X } from 'lucide-react'
import { useSaved } from '@/lib/useSaved'
import { isoDate, isoWeek, parseDate } from '@shared/time'
import type { Block } from '@shared/types'
import { api } from '@/lib/api'
import { act, useStore } from '@/store/app'
import { MODES, dueFlags, rangeDays, rangeTitle, shiftDate, shortRangeTitle, type CalMode, type PlanScope } from '@/lib/calendar'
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
import { PlanPanel, type PlanPreview } from '@/components/PlanPanel'
import { SyncDialog } from '@/components/SyncDialog'
import { Shutdown } from '@/components/Shutdown'
import { NewSlot, type SlotDraft } from '@/components/NewSlot'
import { Button, Header, Popover, Segmented } from '@/components/ui'

export function Calendar({ chatBundles }: { chatBundles?: import('@shared/calendar-bundles').CalendarBundle[] }) {
  const { state, day, setDay, calMode, setCalMode, openCalendar, selectedBlockId, selectBlock, go, planOpen, setPlanOpen } = useStore()
  const s = state!
  const [draft, setDraft] = useState<SlotDraft | null>(null)
  const [sync, setSync] = useState(false)
  const [wrapUp, setWrapUp] = useState(false)
  // The grid has the width to itself; the task drawer is for placing several tasks in one sitting.
  const [tasksOpen, setTasksOpen] = useSaved('calendar-tasks', false)
  const [dragging, setDragging] = useState(false)
  const [scope, setScope] = useState<PlanScope>('week')
  const [preview, setPreview] = useState<PlanPreview | null>(null)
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
    // What a preview would move or remove stays drawn, marked, until Accept or Discard.
    const marked = base.items.map((item) => preview?.leaving[item.id]
      ? { ...item, title: `${preview.leaving[item.id]}: ${item.title}`, look: 'dashed' as const, dim: true, draggable: false }
      : item)
    return { ...base, items: [...marked, ...ghostItems(s, preview?.blocks ?? []), ...chatItems] }
  }, [s, days, preview, chatBundles])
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

  const commands = [
    { label: 'Compare with the calendar…', icon: <CloudUpload size={14} />, onClick: () => setSync(true), hidden: !manual || !s.calendar.connected },
    { label: 'Wrap up the day', icon: <Moon size={14} />, onClick: () => setWrapUp(true), hidden: !(calMode === 'day' && day === today) },
    { label: 'Refresh calendar', icon: <RefreshCw size={14} />, onClick: () => void act(api.refreshCalendar()) }
  ]

  const warnings = s.plan.warnings.length
  const badges: Record<string, string[]> = {}
  for (const r of s.plan.ruleDays ?? []) (badges[r.day] ??= []).push(r.label)
  const sub =
    calMode === 'day'
      ? date.toLocaleDateString(undefined, { weekday: 'long' })
      : calMode === 'week'
        ? `Week ${isoWeek(date).split('-W')[1]}`
        : undefined

  return (
    <div className="on-window flex-1 min-h-0 flex flex-col">
      <Header
        title={<DatePicker day={day} days={days} calMode={calMode} onPick={(d) => openCalendar(d, calMode === 'month' || calMode === 'agenda' ? 'day' : calMode)} />}
        sub={sub}
        nav={
          <>
            <Button kind="ghost" onClick={() => move(-1)} title="Previous (k)">
              <ChevronLeft size={14} />
            </Button>
            <Button onClick={() => setDay(today)} title="Go to today (t)">
              Today
            </Button>
            <Button kind="ghost" onClick={() => move(1)} title="Next (j)">
              <ChevronRight size={14} />
            </Button>
          </>
        }
      >
        <Segmented label="Calendar view" className="@max-4xl:hidden" value={calMode} onChange={setCalMode} options={MODES.map((m) => ({ key: m.key, label: m.label, title: `${m.label} (${m.hotkey})` }))} />
        <select aria-label="Calendar view" value={calMode} onChange={(e) => setCalMode(e.target.value as CalMode)} className="@4xl:hidden h-7 rounded-md bg-sunken px-1 text-[12px]">
          {MODES.map((m) => (
            <option key={m.key} value={m.key}>
              {m.label}
            </option>
          ))}
        </select>
        {warnings > 0 && (
          <Button kind="ghost" onClick={() => go('alerts')} className="text-warn @max-xl:hidden" title="Open Alerts">
            <AlertTriangle size={13} /> {warnings}
          </Button>
        )}
        {!manual && (
          <Button onClick={() => setSync(true)} disabled={!s.calendar.connected} label="Sync" title={s.calendar.connected ? 'Review and push planned blocks to your calendar' : 'Connect your calendar in Settings'}>
            <CloudUpload size={13} />
          </Button>
        )}
        <CalendarMenu commands={[...commands, { label: tasksShown ? 'Close the task drawer' : 'Open the task drawer', icon: <ListChecks size={14} />, onClick: toggleTasks }]} />
        <Button kind={planOpen ? 'primary' : 'default'} onClick={() => setPlanOpen(!planOpen)} label="Preview plan" title="See what planning these dates would change">
          <Sparkles size={13} />
        </Button>
        <span className="flex @max-4xl:hidden">
          <Button kind={tasksShown ? 'primary' : 'default'} onClick={toggleTasks} title={tasksShown ? 'Close the task drawer' : 'Task drawer: place several tasks by dragging'}>
            <ListChecks size={14} />
          </Button>
        </span>
        <Button kind="primary" onClick={() => draftOn(day)} title="New event or time block (c)">
          <Plus size={14} /> New
        </Button>
      </Header>

      {calMode === 'week' && (
        <div className="border-b border-line/50 px-6 @max-3xl:px-3 py-2.5 empty:hidden">
          <BudgetBars week={isoWeek(date)} />
        </div>
      )}

      <div className="relative flex-1 min-h-0 flex">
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
            focusDays={planOpen ? preview?.days : undefined}
            onMove={onMove}
            onCreate={(start, end) => setDraft({ start, end })}
            onSlot={planOpen ? undefined : (start, end) => setDraft({ start, end, kind: 'block' })}
            slot={draft && !draft.timer ? draft : null}
            onDropTask={onDropTask}
            onDropTaskOnBlock={(taskId, blockId) => act(api.addTaskToBlock(blockId, taskId), 'Added to block')}
          />
        )}
        {planOpen ? <PlanPanel scope={scope} setScope={setScope} day={day} onPreview={setPreview} onClose={() => setPlanOpen(false)} /> : <BlockPanel />}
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

/** The range on screen; a click opens a month to jump around in. */
function DatePicker({ day, days, calMode, onPick }: { day: string; days: string[]; calMode: CalMode; onPick: (day: string) => void }) {
  const [open, setOpen] = useState(false)
  return (
    <span className="relative inline-flex no-drag">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} title="Pick a date" className="flex items-center gap-1 rounded-md px-1 -mx-1 hover:bg-hover">
        <span className="whitespace-nowrap @max-4xl:hidden">{rangeTitle(calMode, day)}</span>
        <span className="whitespace-nowrap @4xl:hidden">{shortRangeTitle(calMode, day)}</span>
      </button>
      {open && (
        <Popover onClose={() => setOpen(false)} className="w-[220px] font-normal">
          <MiniMonth selected={day} range={days} onPick={(d) => (setOpen(false), onPick(d))} />
        </Popover>
      )}
    </span>
  )
}

/** One menu for the calendar sources and the commands used now and then. */
function CalendarMenu({ commands }: { commands: { label: string; icon: ReactNode; onClick: () => void; hidden?: boolean }[] }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="relative">
      <Button kind="ghost" onClick={() => setOpen(!open)} title="Calendars and more">
        <span className="flex items-center gap-1 @max-4xl:hidden">
          Calendars <ChevronDown size={13} />
        </span>
        <MoreHorizontal size={15} className="@4xl:hidden" />
      </Button>
      {open && (
        <Popover onClose={() => setOpen(false)} align="right" className="w-64">
          <div className="-mx-2">
            <CalendarList />
          </div>
          <div className="border-t border-line pt-1">
            {commands
              .filter((c) => !c.hidden)
              .map((c) => (
                <button
                  key={c.label}
                  onClick={() => {
                    setOpen(false)
                    c.onClick()
                  }}
                  className="w-full flex items-center gap-2.5 px-2.5 min-h-7 rounded-md text-[12.5px] text-left hover:bg-hover"
                >
                  <span className="text-muted">{c.icon}</span>
                  {c.label}
                </button>
              ))}
          </div>
        </Popover>
      )}
    </div>
  )
}
