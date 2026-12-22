import { areaColor, areaVars } from '@/lib/areaColor'
import { useState, type ReactNode } from 'react'
import type { EventRepeat } from '@shared/api'
import { NO_AREA, noAreaCategory } from '@shared/categories'
import type { Timer } from '@shared/record'
import { addDays, fmtDuration, fmtHM, isoDate, minutesOfDay, parseDate, toHM } from '@shared/time'
import { api } from '@/lib/api'
import { act, useStore } from '@/store/app'
import type { Task } from '@shared/types'
import { protectedCalendar } from '@shared/calendar-targets'
import { blockDestination, slotCandidates, slotProblems } from '@/lib/slotPicker'
import { cx, plainTitle } from '@/lib/util'
import { TaskPicker } from './TaskPicker'
import { Button, Dot, Modal } from './ui'

export interface SlotDraft {
  start: string
  end: string
  /** The running timer being stopped: the slot is the time it measured, to be named and logged. */
  timer?: Timer
  /** What the form opens as when the slot is still ahead: a clicked slot asks for tasks. */
  kind?: 'event' | 'block'
}

const input = 'h-[30px] px-2 rounded-md border border-line bg-panel text-[12.5px] outline-none focus:border-accent'
const TYPE_KEY = 'new-slot-type'
type Kind = 'event' | 'block' | 'log'

function lastKind(): Kind {
  try {
    return localStorage.getItem(TYPE_KEY) === 'event' ? 'event' : 'block'
  } catch {
    return 'block'
  }
}

/**
 * A new slot on the calendar. An event is a real event of your own; a time block holds tasks and is
 * the app's to manage. Both are written to the calendar as soon as they are made. A slot that has
 * passed can instead be logged as time spent, which stays in the app; stopping the timer is that too.
 */
export function NewSlot({ draft, onClose }: { draft: SlotDraft; onClose: () => void }) {
  const state = useStore((s) => s.state)!
  const selectBlock = useStore((s) => s.selectBlock)
  const prefs = state.vault.preferences
  const manual = state.settings.planning !== 'auto'
  const writable = state.calendar.calendars.filter((c) => c.writable && !protectedCalendar(c.name, prefs.protectedCalendars))
  const eventsPossible = state.calendar.connected && writable.length > 0

  const timer = draft.timer
  const past = new Date(draft.end).getTime() <= Date.now()
  const [kind, setKind] = useState<Kind>(() => (timer || past ? 'log' : eventsPossible ? (draft.kind ?? lastKind()) : 'block'))
  // A timer may run past midnight; a drawn slot never does.
  const overnight = draft.end.slice(0, 10) > draft.start.slice(0, 10)
  const [day, setDay] = useState(draft.start.slice(0, 10))
  const [lastDay, setLastDay] = useState(draft.start.slice(0, 10))
  const [allDay, setAllDay] = useState(false)
  const [from, setFrom] = useState(fmtHM(minutesOfDay(new Date(draft.start))))
  const [to, setTo] = useState(fmtHM(minutesOfDay(new Date(draft.end)) || 24 * 60 - 15))

  // event
  const [eventTitle, setEventTitle] = useState('')
  const [description, setDescription] = useState('')
  const [repeat, setRepeat] = useState<EventRepeat | ''>('')
  const [calendarId, setCalendarId] = useState((writable.find((c) => c.name === state.settings.defaultCalendar) ?? writable.find((c) => c.primary) ?? writable[0])?.id ?? '')

  // time block
  const areas = [...prefs.categories.filter((c) => c.key !== 'other'), noAreaCategory(prefs.categories)]
  const [area, setArea] = useState(timer ? (areas.some((c) => c.key === timer.category) ? timer.category : NO_AREA) : (areas[0]?.key ?? NO_AREA))
  const cat = areas.find((c) => c.key === area)
  const defaultTitle = (key: string) => {
    if (key === NO_AREA) return ''
    const c = areas.find((x) => x.key === key)
    return c ? (c.containers[0] ?? c.label) : 'Block'
  }
  const [blockTitle, setBlockTitle] = useState(timer ? timer.title || defaultTitle(area) : defaultTitle(area))
  const [titleEdited, setTitleEdited] = useState(Boolean(timer?.title))
  const [blockCalendar, setBlockCalendar] = useState('')
  const [tasks, setTasks] = useState<string[]>(timer?.taskIds ?? [])
  const [fill, setFill] = useState(true)
  // Until an area is chosen, every task is offered and the first one picked brings its area along.
  const [areaPicked, setAreaPicked] = useState(Boolean(timer))
  const [query, setQuery] = useState('')

  const whole = kind === 'event' && allDay
  const minutes = from && to ? (toHM(to) - toHM(from) + 1440) % 1440 : 0
  const matches = slotCandidates(state.vault.tasks, { query, area: areaPicked && area !== NO_AREA ? area : undefined, minutes, taken: tasks })
  const problems = slotProblems({ kind, day, lastDay, allDay, from, to, title: eventTitle, calendarId, overnight })
  const valid = !problems.length

  const addTask = (t: Task) => {
    setTasks([...tasks, t.id])
    const next = !areaPicked && !tasks.length ? (areas.some((c) => c.key === t.category) ? t.category : NO_AREA) : area
    setArea(next)
    if (!titleEdited) {
      if (next === NO_AREA || kind === 'log') setBlockTitle(plainTitle(t))
      else if (next !== area) setBlockTitle(defaultTitle(next))
    }
  }

  const destination = blockDestination({ name: blockCalendar || (cat?.calendar ?? ''), calendars: state.calendar.calendars, protectedNames: prefs.protectedCalendars, connected: state.calendar.connected, manual })
  const where =
    kind === 'log'
      ? 'Kept in the app: it shows on this calendar as done, not in your other calendars.'
      : kind === 'event'
        ? `Goes to your ${writable.find((c) => c.id === calendarId)?.name ?? 'chosen'} calendar now, as your own event.`
        : destination.text

  const pick = (k: Kind) => {
    setKind(k)
    if (k === 'log') return
    try {
      localStorage.setItem(TYPE_KEY, k)
    } catch {
      /* per-device convenience only */
    }
  }

  const create = async () => {
    if (!valid) return
    if (kind === 'event') {
      const base = { calendarId, title: eventTitle, description, repeat: repeat || undefined }
      const event = whole
        ? { ...base, allDay: true, start: `${day}T00:00:00`, end: `${isoDate(addDays(parseDate(lastDay), 1))}T00:00:00` }
        : { ...base, start: `${day}T${from}:00`, end: `${day}T${to}:00` }
      // The dialog stays when the calendar refuses, so nothing typed is lost.
      if (await act(api.createEvent(event).then(() => true), 'Event added to your calendar')) onClose()
      return
    }
    if (kind === 'log') {
      const endDay = overnight ? isoDate(addDays(parseDate(day), 1)) : day
      // Time on a task counts for its area when none was picked.
      const category = area === NO_AREA ? (state.vault.tasks.find((t) => t.id === tasks[0])?.category ?? area) : area
      const record = { category, title: blockTitle.trim(), start: `${day}T${from}:00`, end: `${endDay}T${to}:00`, taskIds: tasks }
      if (await act((timer ? api.timerStop(record) : api.recordTime(record)).then(() => true), 'Time logged')) onClose()
      return
    }
    const blockId = `pin:${Date.now().toString(36)}`
    onClose()
    selectBlock(blockId)
    await act(
      api.pin({
        blockId,
        category: area,
        title: blockTitle.trim() || defaultTitle(area) || 'Block',
        start: `${day}T${from}:00`,
        end: `${day}T${to}:00`,
        taskIds: tasks,
        ...(blockCalendar && blockCalendar !== cat?.calendar ? { calendar: blockCalendar } : {}),
        ...(!manual && fill && area !== NO_AREA ? { fill: true } : {})
      })
    )
  }

  return (
    <Modal title={timer ? 'Stop the timer' : 'New calendar entry'} onClose={onClose} width="max-w-md">
      <form
        className="p-5 flex flex-col gap-3 text-[12.5px]"
        onSubmit={(e) => {
          e.preventDefault()
          void create()
        }}
      >
        {timer && <div className="text-[15px] font-semibold">Stop the timer</div>}
        <div className={cx('flex rounded-lg bg-sunken p-0.5', timer && 'hidden')}>
          {(
            [
              ['event', 'Event'],
              ['block', 'Time block'],
              ...(past ? [['log', 'Log time'] as const] : [])
            ] as const
          ).map(([k, label]) => (
            <button
              type="button"
              key={k}
              disabled={k === 'event' && !eventsPossible}
              onClick={() => pick(k)}
              title={k === 'log' ? 'What you did, kept in the app' : k === 'block' ? 'Time set aside for tasks' : eventsPossible ? 'A real event in your calendar' : 'Connect a calendar you can write to first'}
              className={cx('flex-1 h-7 rounded-md font-medium disabled:opacity-40', kind === k ? 'bg-panel shadow-sm' : 'text-muted')}
            >
              {label}
            </button>
          ))}
        </div>

        {kind === 'event' ? (
          <input autoFocus className="h-9 px-2 rounded-md border border-line bg-bg text-[14px] outline-none focus:border-accent" placeholder="Add title" value={eventTitle} onChange={(e) => setEventTitle(e.target.value)} />
        ) : (
          <>
            <div className="flex flex-wrap gap-1">
              {areas.map((c) => (
                <button
                  type="button"
                  key={c.key}
                  onClick={() => {
                    setAreaPicked(true)
                    setArea(c.key)
                    setTasks([])
                    setBlockCalendar('')
                    if (!titleEdited) setBlockTitle(defaultTitle(c.key))
                  }}
                  className={cx('flex items-center gap-1.5 px-2 h-6 rounded-full border text-[11.5px]', area === c.key ? 'border-accent bg-accent-soft' : 'border-line text-muted hover:bg-hover')}
                >
                  <Dot color={areaColor(state, c.key)} /> {c.label}
                </button>
              ))}
            </div>
            <div className="flex flex-col gap-1">
              <TaskPicker autoFocus={!timer} query={query} onQuery={setQuery} matches={matches} onPick={addTask} />
              {tasks.map((id) => (
                <div key={id} className="flex items-center gap-2 px-1">
                  <span className="text-ok">✓</span>
                  <span className="flex-1 min-w-0 truncate">{state.vault.tasks.find((t) => t.id === id)?.title.replace(/\*\*|`/g, '')}</span>
                  <button type="button" onClick={() => setTasks(tasks.filter((x) => x !== id))} className="text-faint hover:text-danger">
                    Remove
                  </button>
                </div>
              ))}
            </div>
            <input
              autoFocus={Boolean(timer)}
              aria-label="Title"
              className="h-9 px-2 rounded-md border border-line bg-bg text-[14px] outline-none focus:border-accent"
              value={blockTitle}
              placeholder={kind === 'log' ? 'What was it?' : area === NO_AREA ? 'e.g. Doctor, Errands, Call' : 'Title'}
              onChange={(e) => {
                setBlockTitle(e.target.value)
                setTitleEdited(true)
              }}
            />
          </>
        )}

        <div className="flex flex-wrap items-end gap-2">
          <Field label={whole ? 'First day' : 'Date'}>
            <input type="date" className={input} value={day} onChange={(e) => (setDay(e.target.value), e.target.value > lastDay && setLastDay(e.target.value))} />
          </Field>
          {whole ? (
            <Field label="Last day">
              <input type="date" className={input} value={lastDay} min={day} onChange={(e) => setLastDay(e.target.value)} />
            </Field>
          ) : (
            <>
              <Field label="Starts">
                <input type="time" step={kind === 'log' ? 60 : 900} className={input} value={from} onChange={(e) => setFrom(e.target.value)} />
              </Field>
              <Field label="Ends">
                <input type="time" step={kind === 'log' ? 60 : 900} className={input} value={to} onChange={(e) => setTo(e.target.value)} />
              </Field>
              {minutes > 0 && <span className="pb-1.5 text-faint">{fmtDuration(minutes)}</span>}
            </>
          )}
          {kind === 'event' && (
            <label className="flex items-center gap-1.5 ml-1 pb-1.5">
              <input type="checkbox" checked={allDay} onChange={(e) => setAllDay(e.target.checked)} /> All day
            </label>
          )}
        </div>

        {kind === 'event' ? (
          <>
            <select className={cx(input, 'w-fit')} value={repeat} onChange={(e) => setRepeat(e.target.value as EventRepeat | '')}>
              <option value="">Does not repeat</option>
              <option value="daily">Daily</option>
              <option value="weekdays">Every weekday (Monday to Friday)</option>
              <option value="weekly">Weekly on {day ? parseDate(day).toLocaleDateString('en-GB', { weekday: 'long' }) : 'this day'}</option>
              <option value="monthly">Monthly on day {day ? parseDate(day).getDate() : ''}</option>
            </select>
            <label className="flex items-center gap-2">
              <Dot color={writable.find((c) => c.id === calendarId)?.color ?? areaVars()['--a']} />
              <select className={cx(input, 'flex-1 min-w-0')} value={calendarId} onChange={(e) => setCalendarId(e.target.value)}>
                {writable.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                    {c.source ? ` · ${c.source}` : ''}
                  </option>
                ))}
              </select>
            </label>
            <textarea className="px-2 py-1.5 rounded-md border border-line bg-bg text-[12.5px] resize-none outline-none focus:border-accent" rows={3} placeholder="Description (optional)" value={description} onChange={(e) => setDescription(e.target.value)} />
          </>
        ) : (
          <>
            <label className={cx('flex items-center gap-2', kind === 'log' && 'hidden')}>
              <span className="text-muted shrink-0">Calendar</span>
              <select className={cx(input, 'flex-1 min-w-0')} value={blockCalendar} onChange={(e) => setBlockCalendar(e.target.value)}>
                <option value="">{cat?.calendar ?? 'The area’s calendar'} (this area’s)</option>
                {writable
                  .filter((c) => c.name !== cat?.calendar)
                  .map((c) => (
                    <option key={c.id} value={c.name}>
                      {c.name}
                    </option>
                  ))}
              </select>
            </label>
            {kind === 'block' && !manual && area !== NO_AREA && (
              <label className="flex items-center gap-2">
                <input type="checkbox" checked={fill} onChange={(e) => setFill(e.target.checked)} /> Fill the rest with {cat?.label ?? 'this area'}’s tasks automatically
              </label>
            )}
          </>
        )}

        <p className={cx('text-[11px]', kind === 'block' && destination.localOnly ? 'text-warn' : 'text-faint')}>{where}</p>
        {!valid && (
          <p role="status" className="text-[11.5px] text-warn">
            Before saving: {problems.join(' · ').toLowerCase()}.
          </p>
        )}
        <div className="flex gap-2 justify-end">
          {timer && (
            <span className="mr-auto">
              <Button kind="danger" onClick={() => void act(api.timerCancel(), 'Timer discarded').then(onClose)}>
                Discard
              </Button>
            </span>
          )}
          <Button kind="ghost" onClick={onClose}>
            {timer ? 'Keep running' : 'Cancel'}
          </Button>
          <button type="submit" disabled={!valid} className="inline-flex items-center gap-1.5 px-3 h-7 rounded-md text-[12.5px] font-medium bg-accent-btn text-white hover:opacity-90 disabled:opacity-40">
            {kind === 'log' ? 'Log' : 'Save'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-0.5">
      <span className="text-[11px] text-muted">{label}</span>
      {children}
    </label>
  )
}
