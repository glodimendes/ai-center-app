import { areaColor } from '@/lib/areaColor'
import { useEffect, useMemo, useState } from 'react'
import { AlignLeft, CalendarDays, Check, Clock3, Minus, Pencil, Pin, PinOff, Plus, Trash2, X } from 'lucide-react'
import type { Block, CalEvent, LogStatus, Task } from '@shared/types'
import { isAppOnlyLog } from '@shared/record'
import { addDays, fmtDuration, fmtHM, isoDate, minutesOfDay, parseDate } from '@shared/time'
import { api } from '@/lib/api'
import { act, useStore } from '@/store/app'
import { ACCEPTS_TASKS, REMOVABLE, blockMinutes, blockTitle, eventKey, eventLock, heldSlots, holdKey, isSynced, logFor, pinFromBlock } from '@/lib/plan'
import { categoryOf, cx, inlineMd, parseMinutes } from '@/lib/util'
import { Button, Dot } from './ui'
import { TimerControl } from './Timer'
import { EventEditor, EventAvailability } from './block-panel/EventPanel'
import { EventRow } from './EventFields'
import { PostponeBlock, Duration, AddTask } from './block-panel/BlockTools'

const timeRange = (s: string, e: string) => `${fmtHM(minutesOfDay(new Date(s)))}–${fmtHM(minutesOfDay(new Date(e)))}`

export function BlockPanel() {
  const { state, selectedBlockId, selectBlock } = useStore()
  if (!state || !selectedBlockId) return null
  const block = state.plan.blocks.find((b) => b.id === selectedBlockId)
  if (block?.kind === 'break')
    return (
      <Shell onClose={() => selectBlock(null)}>
        <div className="text-[15px] font-semibold">{block.title}</div>
        <div className="text-muted text-[12px] mt-1">{timeRange(block.start, block.end)}</div>
        <p className="mt-4 text-[11.5px] text-faint">Protected break. It floats inside its window (Settings → Planning rules) and isn't synced to your calendar.</p>
        <div className="mt-3">
          <Button kind="danger" onClick={() => void act(api.removeBlock(block.id), 'Break removed for this day').then(() => selectBlock(null))}>
            <Trash2 size={13} /> Remove this break today
          </Button>
        </div>
      </Shell>
    )
  if (block) return <BlockDetail key={block.id} block={block} onClose={() => selectBlock(null)} />
  const hold = heldSlots(state).find((h) => holdKey(h) === selectedBlockId)
  if (hold)
    return (
      <Shell onClose={() => selectBlock(null)}>
        <div className="text-[15px] font-semibold">Kept free</div>
        <div className="text-muted text-[12px] mt-1">
          {new Date(hold.start).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' })} · {timeRange(hold.start, hold.end)}
        </div>
        <p className="mt-4 text-[11.5px] text-faint">
          You removed a block here. The planner leaves this time empty until you re-plan, so you can drag a task or another block into it first.
        </p>
        <div className="mt-3">
          <Button onClick={() => void act(api.releaseHold(hold.start, hold.end), 'The planner may use this time again').then(() => selectBlock(null))}>Let the planner use it</Button>
        </div>
      </Shell>
    )
  const ev = state.events.find((e) => eventKey(e) === selectedBlockId)
  if (!ev) return null
  return <EventDetails key={eventKey(ev)} ev={ev} onClose={() => selectBlock(null)} />
}

function EventDetails({ ev, onClose }: { ev: CalEvent; onClose: () => void }) {
  const state = useStore((s) => s.state)!
  const [editing, setEditing] = useState(false)
  const lock = eventLock(state, ev)
  const calendar = state.calendar.calendars.find((c) => c.id === ev.calendarId)
  const dateLabel = (date: Date) => date.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
  const timeLabel = (date: Date) => fmtHM(minutesOfDay(date))
  const start = ev.allDay ? parseDate(ev.start) : new Date(ev.start)
  const end = ev.allDay ? addDays(parseDate(ev.end), -1) : new Date(ev.end)
  const sameDay = isoDate(start) === isoDate(end)
  const dates = sameDay ? dateLabel(start) : `${dateLabel(start)} – ${dateLabel(end)}`
  const description = ev.description && eventDescriptionText(ev.description)

  return (
    <Shell onClose={onClose}>
      <h2 className="pr-6 text-[21px] font-semibold leading-tight [overflow-wrap:anywhere]">{ev.title}</h2>
      <div className="mt-3 text-[13px]">
        <EventRow icon={Clock3}>
          <div className="py-2">
            <div>{dates}</div>
            <div className="text-muted">{ev.allDay ? 'All day' : `${timeLabel(start)} – ${timeLabel(end)}`}</div>
          </div>
        </EventRow>
        <EventRow icon={CalendarDays}>
          <div className="flex items-center gap-2 py-2">
            <Dot color={calendar?.color ?? 'var(--color-accent)'} /> <span className="min-w-0 break-words">{ev.calendarName}</span>
          </div>
        </EventRow>
        {description && <EventRow icon={AlignLeft}><p className="whitespace-pre-wrap py-2 [overflow-wrap:anywhere]">{description}</p></EventRow>}
      </div>
      {lock ? <p className="mt-3 text-[11.5px] text-muted">{lock}</p> : (
        <Button className="mt-3" onClick={() => setEditing(true)}><Pencil size={14} /> Edit event</Button>
      )}
      <div className="mt-4 border-t border-line"><EventAvailability ev={ev} /></div>
      {editing && <EventEditor ev={ev} onClose={() => setEditing(false)} />}
    </Shell>
  )
}

function eventDescriptionText(description: string): string {
  // Google descriptions can contain HTML. Read their text from an inert template.
  if (!/<\/?[a-z][^>]*>/i.test(description)) return description
  const template = document.createElement('template')
  template.innerHTML = description.replace(/<br\b[^>]*>|<\/(?:div|p|li)>/gi, '\n')
  return template.content.textContent?.trim() ?? ''
}

function Shell({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
  return (
    <aside className="w-80 shrink-0 border-l border-line bg-panel-side overflow-y-auto @max-6xl:absolute @max-6xl:inset-y-0 @max-6xl:right-0 @max-6xl:z-30 @max-6xl:max-w-[92%] @max-6xl:shadow-pop">
      <div className="flex justify-end p-2">
        <Button kind="ghost" onClick={onClose} title="Close">
          <X size={14} />
        </Button>
      </div>
      <div className="px-5 pb-6 -mt-4">{children}</div>
    </aside>
  )
}

function BlockDetail({ block, onClose }: { block: Block; onClose: () => void }) {
  const state = useStore((s) => s.state)!
  const cat = categoryOf(state, block.category)
  const planned = blockMinutes(block)
  const existing = logFor(state, block)
  const tasks = useMemo(
    () => block.chunks.map((c) => ({ chunk: c, task: state.vault.tasks.find((t) => t.id === c.taskId) })).filter((x): x is { chunk: typeof x.chunk; task: Task } => Boolean(x.task)),
    [block, state.vault.tasks]
  )
  const [status, setStatus] = useState<LogStatus>(existing?.status ?? 'done')
  // A block still running is logged with the time spent so far (to 5 min), not its whole planned length.
  const elapsed = Math.round((Date.now() - new Date(block.start).getTime()) / 300_000) * 5
  const [actual, setActual] = useState(String(existing?.actualMin ?? (elapsed > 0 && elapsed < planned ? elapsed : planned)))
  const [note, setNote] = useState(existing?.note ?? '')
  const [taskState, setTaskState] = useState<Record<string, { done: boolean; remaining: string }>>({})
  const ended = new Date(block.end).getTime() <= Date.now()
  const started = new Date(block.start).getTime() <= Date.now()
  // Time logged after the fact: the entry is the whole block.
  const record = Boolean(existing) && isAppOnlyLog(block.id)

  useEffect(() => {
    setTaskState(Object.fromEntries(tasks.map(({ task }) => [task.id, { done: task.done, remaining: task.estimateMin ? String(task.estimateMin) : '' }])))
  }, [tasks])

  const actualMin = parseMinutes(actual)
  const step = (d: number) => setActual(String(Math.max(0, (actualMin ?? planned) + d)))

  const writeLog = async (status: LogStatus) => {
    const entry = {
      blockId: block.id,
      date: block.start.slice(0, 10),
      category: block.category,
      title: blockTitle(block),
      start: block.start,
      plannedMin: planned,
      actualMin: status === 'skipped' ? 0 : actualMin!,
      status,
      note: note.trim() || undefined,
      taskIds: tasks.map((t) => t.task.id)
    }
    // Planner-generated blocks are pinned once logged so the record keeps its slot.
    const pin = block.kind === 'container' ? undefined : pinFromBlock(block, block.start, block.end)
    await act(api.logBlock(entry, pin))
    return entry
  }

  const save = async () => {
    if (actualMin === null && status !== 'skipped') return useStore.getState().toast('Enter the time you spent, e.g. 1h20 or 80.', 'error')
    const entry = await writeLog(status)
    for (const { task } of tasks) {
      const st = taskState[task.id]
      if (!st) continue
      if (st.done && !task.done) await act(api.patchTask(task.id, { done: true }))
      else if (!st.done) {
        const rem = parseMinutes(st.remaining)
        if (rem !== null && rem !== task.estimateMin) await act(api.patchTask(task.id, { estimateMin: rem }))
      }
    }
    useStore.getState().toast(`Logged ${fmtDuration(entry.actualMin)} on ${entry.title}`)
  }

  /** Checking a task saves at once: the task is marked done and, once the block has started, the log is written too. */
  const toggleTask = async (task: Task) => {
    const st = taskState[task.id] ?? { done: task.done, remaining: '' }
    const next = { ...taskState, [task.id]: { ...st, done: !st.done } }
    setTaskState(next)
    if (started && actualMin !== null) {
      // Status follows the checkboxes; time spent is whatever the field below says (planned by default).
      const auto: LogStatus = tasks.every(({ task: t }) => next[t.id]?.done ?? t.done) ? 'done' : 'partial'
      setStatus(auto)
      // Logged first: that pins the block with its tasks, so a checked task stays listed here.
      await writeLog(auto)
    }
    // A habit's line stays open: the block log above is what counts as a session.
    if (task.perWeek) {
      if (!started) useStore.getState().toast('Habit sessions count once their block has started.', 'info')
      return
    }
    await act(api.patchTask(task.id, { done: !st.done }))
  }

  const accepts = ACCEPTS_TASKS.has(block.kind) && !existing && !ended
  const removable = REMOVABLE.has(block.kind)
  const manual = state.settings.planning !== 'auto'
  const removeBlock = async () => {
    const snapshot = block
    const entry = existing
    const ok = await act(api.removeBlock(block.id).then(() => true))
    if (!ok) return
    onClose()
    if (record) return useStore.getState().toast('Logged time removed', 'info', { label: 'Undo', run: () => void act(api.logBlock(entry!, pinFromBlock(snapshot, snapshot.start, snapshot.end)), 'Restored') })
    useStore.getState().toast(block.kind === 'container' ? 'Calendar event no longer used for tasks' : manual ? 'Time block removed' : 'Block removed; its time stays free until you re-plan', 'info', {
      label: 'Undo',
      run: () => void act(api.restoreBlock(snapshot), 'Block restored')
    })
  }
  const removeTask = (taskId: string) => act(api.removeTaskFromBlock(block.id, taskId), 'Removed from this block')

  // Delete/Backspace removes the selected block, unless the user is typing somewhere.
  useEffect(() => {
    if (!removable) return
    const onKey = (e: KeyboardEvent) => {
      if ((e.key !== 'Delete' && e.key !== 'Backspace') || e.metaKey || e.ctrlKey || e.altKey || document.querySelector('[data-modal]')) return
      const el = document.activeElement as HTMLElement | null
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)) return
      e.preventDefault()
      void removeBlock()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [block.id, block.kind, removable])

  const togglePin = async () => {
    if (block.pinned) await act(api.unpin(block.id), 'Unpinned: the planner may move it again')
    else await act(api.pin(pinFromBlock(block, block.start, block.end)), 'Pinned in place')
  }

  return (
    <Shell onClose={onClose}>
      <div className="flex items-center gap-2 text-[11.5px] text-muted">
        <Dot color={areaColor(state, block.category)} /> {cat.label}
        <span>·</span>
        <span>{record ? 'Logged time' : block.calendarName}</span>
      </div>
      <div className="text-[15px] font-semibold mt-1">{blockTitle(block)}</div>
      <div className="text-muted text-[12px] mt-0.5">
        {new Date(block.start).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' })} · {timeRange(block.start, block.end)} ·{' '}
        {fmtDuration(planned)}
      </div>
      <div className="text-[11.5px] text-faint mt-1">
        {block.kind === 'container' && 'Existing calendar block, filled by the planner'}
        {block.kind === 'proposed' && (isSynced(state, block) ? 'Planned · synced to calendar' : 'Planned · not yet synced')}
        {block.kind === 'topup' && 'Reserved to reach the weekly budget'}
        {record && 'Kept in the app, not in your other calendars'}
        {block.kind === 'pinned' && !record && (manual ? `Time block${state.calendar.connected ? (isSynced(state, block) ? ' · in your calendar' : ' · not in your calendar yet') : ''}` : block.fill ? `Your block: stays where you put it, filled with ${cat.label} tasks` : 'Pinned: stays where you put it')}
      </div>

      {block.kind !== 'container' && !record && (
        <div className="mt-3 flex items-center gap-2">
          {!manual && (
            <Button onClick={togglePin}>
              {block.pinned ? <PinOff size={13} /> : <Pin size={13} />} {block.pinned ? 'Unpin' : 'Pin here'}
            </Button>
          )}
          {!existing && !ended && <Duration block={block} />}
        </div>
      )}
      {started && !ended && !record && (
        <div className="mt-3">
          <TimerControl init={{ title: blockTitle(block), category: block.category, taskIds: tasks.filter((t) => !t.task.done).map((t) => t.task.id) }} />
        </div>
      )}
      {!existing && !ended && tasks.some(({ task }) => !task.done) && <PostponeBlock block={block} />}

      {(tasks.length > 0 || accepts) && (
        <section className="mt-5">
          <h3 className="text-[12px] text-faint mb-2">Tasks in this block</h3>
          <div className="flex flex-col gap-2">
            {tasks.map(({ task, chunk }) => {
              const st = taskState[task.id] ?? { done: task.done, remaining: '' }
              return (
                <div key={task.id} className="flex items-start gap-2">
                  <button
                    onClick={() => void toggleTask(task)}
                    title={st.done ? 'Mark not done' : 'Mark done'}
                    aria-label={`${st.done ? 'Mark not done' : 'Mark done'}: ${task.title.replace(/\*\*|`/g, '')}`}
                    className={cx('hit mt-0.5 w-4 h-4 rounded border grid place-items-center shrink-0', st.done ? 'bg-accent-btn border-accent-btn text-white' : 'border-faint')}
                  >
                    {st.done && <Check size={11} strokeWidth={3} />}
                  </button>
                  <div className="flex-1 min-w-0">
                    <div className={cx('text-[12.5px] [overflow-wrap:anywhere]', st.done && 'line-through text-muted')} dangerouslySetInnerHTML={{ __html: inlineMd(task.title) }} />
                    {!record && <div className="text-[11px] text-faint">{fmtDuration(chunk.minutes)} planned here</div>}
                    {!st.done && started && (
                      <label className="flex items-center gap-1.5 mt-1 text-[11px] text-muted">
                        Still needs
                        <input
                          value={st.remaining}
                          onChange={(e) => setTaskState({ ...taskState, [task.id]: { ...st, remaining: e.target.value } })}
                          placeholder="e.g. 1h"
                          className="w-16 px-1.5 py-0.5 rounded border border-line bg-bg text-ink"
                        />
                      </label>
                    )}
                  </div>
                  {ACCEPTS_TASKS.has(block.kind) && !existing && (
                    <button onClick={() => removeTask(task.id)} title="Take out of this block (planned elsewhere)" className="hit mt-0.5 text-faint hover:text-danger shrink-0">
                      <X size={13} />
                    </button>
                  )}
                </div>
              )
            })}
          </div>
          {accepts && <AddTask block={block} />}
        </section>
      )}

      {removable && (
        <section className="mt-5">
          <Button kind="danger" onClick={removeBlock} title="Delete / Backspace">
            <Trash2 size={13} /> {record ? 'Remove entry' : 'Remove block'}
          </Button>
          <p className="mt-1.5 text-[11px] text-faint">
            {record
              ? 'Removes this logged time. Its tasks stay as they are.'
              : block.kind === 'container'
              ? 'Stop using this calendar event for tasks (the event itself stays).'
              : manual
                ? 'Removes the block, from your calendar too. Its tasks stay open.'
                : 'Remove this block. Its time stays free until you re-plan, and its tasks are planned elsewhere. If it was synced, the next Sync removes it from your calendar.'}
          </p>
        </section>
      )}

      <section className="mt-6 border-t border-line pt-4">
        <h3 className="text-[12px] text-faint mb-2">{existing ? 'Logged' : ended ? 'Log this block' : started ? 'Log (in progress)' : 'Log time'}</h3>
        <div className="flex gap-1 mb-3">
          {(['done', 'partial', 'skipped'] as LogStatus[]).map((s) => (
            <button
              key={s}
              onClick={() => setStatus(s)}
              className={cx('flex-1 h-7 rounded-md border text-[12px] capitalize', status === s ? 'bg-accent-btn text-white border-accent' : 'border-line hover:bg-hover')}
            >
              {s}
            </button>
          ))}
        </div>
        {status !== 'skipped' && (
          <>
            <div className="text-[11.5px] text-muted mb-1">Time actually spent</div>
            <div className="flex items-center gap-1">
              <Button onClick={() => step(-15)} title="−15 min">
                <Minus size={13} />
              </Button>
              <input
                value={actual}
                onChange={(e) => setActual(e.target.value)}
                className="w-20 h-7 text-center rounded-md border border-line bg-bg text-[13px] font-medium"
              />
              <Button onClick={() => step(15)} title="+15 min">
                <Plus size={13} />
              </Button>
              <span className="text-[11.5px] text-muted ml-1">
                {actualMin !== null ? fmtDuration(actualMin) : '?'}
                {actualMin !== null && actualMin !== planned && (
                  <span className={actualMin > planned ? 'text-ok' : 'text-warn'}> ({actualMin > planned ? '+' : ''}{fmtDuration(actualMin - planned)})</span>
                )}
              </span>
            </div>
            <div className="flex gap-1 mt-2">
              {[0.5, 0.75, 1, 1.25, 1.5].map((f) => (
                <button key={f} onClick={() => setActual(String(Math.round((planned * f) / 5) * 5))} className="px-1.5 h-6 rounded border border-line text-[11px] text-muted hover:bg-hover">
                  {fmtDuration(Math.round((planned * f) / 5) * 5)}
                </button>
              ))}
            </div>
          </>
        )}
        <textarea
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Note (optional)"
          rows={2}
          className="mt-3 w-full px-2 py-1.5 rounded-md border border-line bg-bg text-[12.5px] resize-none"
        />
        <div className="flex gap-2 mt-2">
          <Button kind="primary" onClick={save}>
            {existing ? 'Update log' : 'Save log'}
          </Button>
          {existing && !record && (
            <Button kind="ghost" onClick={() => act(api.unlog(block.id, block.start), 'Log removed')}>
              Remove log
            </Button>
          )}
        </div>
      </section>
    </Shell>
  )
}

/** Postpone every open task in the block; the planner moves them out until that date. */
