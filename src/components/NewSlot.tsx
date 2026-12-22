import { areaColor, areaVars } from '@/lib/areaColor'
import { useState, type ReactNode } from 'react'
import { CalendarDays, X } from 'lucide-react'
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
import { EventDescription, EventField, EventRow, EventWhen, eventInput, eventSave, eventTitleInput } from './EventFields'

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
  const [repeat, setRepeat] = useState<'daily' | 'weekdays' | 'weekly' | 'monthly' | 'custom' | ''>('')
  const [repeatInterval, setRepeatInterval] = useState(1)
  const [repeatFrequency, setRepeatFrequency] = useState<'daily' | 'weekly' | 'monthly' | 'yearly'>('weekly')
  const [calendarId, setCalendarId] = useState((writable.find((c) => c.name === state.settings.defaultCalendar) ?? writable.find((c) => c.primary) ?? writable[0])?.id ?? '')
  const [savingEvent, setSavingEvent] = useState(false)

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
  const calendar = writable.find((c) => c.id === calendarId)
  const problems = slotProblems({ kind, day, lastDay, allDay, from, to, title: eventTitle, calendarId: eventsPossible && calendar ? calendar.id : '', overnight })
  const valid = !problems.length && (kind !== 'event' || repeat !== 'custom' || (Number.isInteger(repeatInterval) && repeatInterval >= 1 && repeatInterval <= 999))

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
    if (!valid || savingEvent) return
    if (kind === 'event') {
      const eventRepeat: EventRepeat | undefined = repeat === 'custom' ? { frequency: repeatFrequency, interval: repeatInterval } : repeat || undefined
      const base = { calendarId, title: eventTitle, description, repeat: eventRepeat }
      const event = whole
        ? { ...base, allDay: true, start: `${day}T00:00:00`, end: `${isoDate(addDays(parseDate(lastDay), 1))}T00:00:00` }
        : { ...base, start: `${day}T${from}:00`, end: `${day}T${to}:00` }
      // The dialog stays when the calendar refuses, so nothing typed is lost.
      setSavingEvent(true)
      const saved = await act(api.createEvent(event).then(() => true), 'Event added to your calendar')
      setSavingEvent(false)
      if (saved) onClose()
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

  const close = () => { if (!savingEvent) onClose() }

  return (
    <Modal title={timer ? 'Stop the timer' : kind === 'event' ? 'New event' : 'New calendar entry'} onClose={close} width={kind === 'event' ? 'max-w-[520px]' : 'max-w-md'}>
      <form
        className="p-5 flex flex-col gap-3 text-[12.5px]"
        onSubmit={(e) => {
          e.preventDefault()
          void create()
        }}
      >
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-[14px] font-semibold">{timer ? 'Stop the timer' : kind === 'event' ? 'New event' : 'New calendar entry'}</h2>
          <Button kind="ghost" title="Close" onClick={close} disabled={savingEvent}><X size={16} /></Button>
        </div>
        {kind === 'event' && (
          <input autoFocus aria-label="Title" className={eventTitleInput} placeholder="Add title" value={eventTitle} onChange={(e) => setEventTitle(e.target.value)} />
        )}
        <div role="group" aria-label="Entry type" className={cx('flex flex-wrap gap-1.5', timer && 'hidden')}>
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
              disabled={savingEvent || (k === 'event' && !eventsPossible)}
              aria-pressed={kind === k}
              onClick={() => pick(k)}
              title={k === 'log' ? 'What you did, kept in the app' : k === 'block' ? 'Time set aside for tasks' : eventsPossible ? 'A real event in your calendar' : 'Connect a calendar you can write to first'}
              className={cx('h-8 rounded-full px-3 font-medium disabled:opacity-40', kind === k ? 'bg-accent-soft text-ink' : 'text-muted hover:bg-hover')}
            >
              {label}
            </button>
          ))}
        </div>

        {kind !== 'event' && (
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

        {kind !== 'event' && <div className="flex flex-wrap items-end gap-2">
          <Field label="Date">
            <input type="date" className={input} value={day} onChange={(e) => (setDay(e.target.value), e.target.value > lastDay && setLastDay(e.target.value))} />
          </Field>
          <Field label="Starts">
            <input type="time" step={kind === 'log' ? 60 : 900} className={input} value={from} onChange={(e) => setFrom(e.target.value)} />
          </Field>
          <Field label="Ends">
            <input type="time" step={kind === 'log' ? 60 : 900} className={input} value={to} onChange={(e) => setTo(e.target.value)} />
          </Field>
          {minutes > 0 && <span className="pb-1.5 text-faint">{fmtDuration(minutes)}</span>}
        </div>}

        {kind === 'event' ? (
          <>
            <EventWhen options={
              <>
                <label className="flex items-center gap-2">
                  <input type="checkbox" className="accent-accent-btn" checked={allDay} onChange={(e) => setAllDay(e.target.checked)} /> All day
                </label>
                <select aria-label="Repeat" className={eventInput} value={repeat} onChange={(e) => setRepeat(e.target.value as typeof repeat)}>
                  <option value="">Does not repeat</option>
                  <option value="daily">Daily</option>
                  <option value="weekdays">Every weekday (Monday to Friday)</option>
                  <option value="weekly">Weekly on {day ? parseDate(day).toLocaleDateString('en-GB', { weekday: 'long' }) : 'this day'}</option>
                  <option value="monthly">Monthly on day {day ? parseDate(day).getDate() : ''}</option>
                  <option value="custom">Custom…</option>
                </select>
                {repeat === 'custom' && <div className="flex items-center gap-2">
                  <label>Every <input aria-label="Repeat interval" type="number" min="1" max="999" value={repeatInterval} onChange={(e) => setRepeatInterval(e.target.valueAsNumber)} className={cx(eventInput, 'w-16')} /></label>
                  <select aria-label="Repeat unit" className={eventInput} value={repeatFrequency} onChange={(e) => setRepeatFrequency(e.target.value as typeof repeatFrequency)}>
                    <option value="daily">days</option><option value="weekly">weeks</option><option value="monthly">months</option><option value="yearly">years</option>
                  </select>
                </div>}
              </>
            }>
              <EventField label={whole ? 'First day' : 'Date'}>
                <input type="date" className={eventInput} value={day} onChange={(e) => {
                  setDay(e.target.value)
                  if (e.target.value > lastDay) setLastDay(e.target.value)
                }} />
              </EventField>
              {whole ? (
                <EventField label="Last day">
                  <input type="date" className={eventInput} value={lastDay} min={day} onChange={(e) => setLastDay(e.target.value)} />
                </EventField>
              ) : (
                <>
                  <EventField label="Starts"><input type="time" className={eventInput} value={from} onChange={(e) => setFrom(e.target.value)} /></EventField>
                  <EventField label="Ends"><input type="time" className={eventInput} value={to} onChange={(e) => setTo(e.target.value)} /></EventField>
                </>
              )}
            </EventWhen>
            <EventRow icon={CalendarDays}>
              <EventField label="Calendar">
                <span className="flex min-w-0 items-center gap-2">
                  <Dot color={calendar?.color ?? areaVars()['--a']} />
                  <select className={cx(eventInput, 'flex-1')} value={calendarId} onChange={(e) => setCalendarId(e.target.value)}>
                    {!calendar && <option value="">Choose a calendar</option>}
                    {writable.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                        {c.source ? ` · ${c.source}` : ''}
                      </option>
                    ))}
                  </select>
                </span>
              </EventField>
            </EventRow>
            <EventDescription value={description} onChange={setDescription} />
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

        {kind !== 'event' && <p className={cx('text-[11px]', kind === 'block' && destination.localOnly ? 'text-warn' : 'text-faint')}>{where}</p>}
        {!valid && (
          <p role="status" className="text-[11.5px] text-warn">
            Before saving: {problems.join(' · ').toLowerCase()}.
          </p>
        )}
        <div className={cx('flex items-center gap-2 justify-end', kind === 'event' && 'border-t border-line pt-3')}>
          {timer && (
            <span className="mr-auto">
              <Button kind="danger" onClick={() => void act(api.timerCancel(), 'Timer discarded').then(onClose)}>
                Discard
              </Button>
            </span>
          )}
          <Button kind="ghost" onClick={close} disabled={savingEvent}>
            {timer ? 'Keep running' : 'Cancel'}
          </Button>
          <button type="submit" disabled={!valid || savingEvent} className={eventSave}>
            {savingEvent ? 'Saving…' : kind === 'log' ? 'Log' : 'Save'}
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
