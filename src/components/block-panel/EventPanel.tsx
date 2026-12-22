import { useState } from 'react'
import { differenceInCalendarDays } from 'date-fns'
import { CalendarDays, Trash2, X } from 'lucide-react'
import type { CalEvent } from '@shared/types'
import { addDays, fmtHM, isoDate, localISO, minutesOfDay, parseDate } from '@shared/time'
import { api } from '@/lib/api'
import { act, useStore } from '@/store/app'
import { eventAvailability, eventLock } from '@/lib/plan'
import { cx } from '@/lib/util'
import { Button, Dot, Modal } from '../ui'
import { EventDescription, EventField, EventRow, EventWhen, eventInput, eventSave, eventTitleInput } from '../EventFields'

const hhmm = (iso: string) => fmtHM(minutesOfDay(new Date(iso)))
const dayOf = (iso: string) => localISO(new Date(iso)).slice(0, 10)

/** Hand edits of the user's own event (this occurrence only). Saved only on Save / Delete; nothing else changes events. */
export function EventEditor({ ev, onClose }: { ev: CalEvent; onClose: () => void }) {
  const state = useStore((s) => s.state)!
  const selectBlock = useStore((s) => s.selectBlock)
  const lock = eventLock(state, ev)
  const calendar = state.calendar.calendars.find((c) => c.id === ev.calendarId)
  const firstDay = dayOf(ev.start)
  // All-day events end at the midnight after their last day.
  const finalDay = ev.allDay ? isoDate(addDays(parseDate(ev.end), -1)) : dayOf(ev.end)
  const [title, setTitle] = useState(ev.title)
  const [day, setDay] = useState(firstDay)
  const [lastDay, setLastDay] = useState(finalDay)
  const [from, setFrom] = useState(hhmm(ev.start))
  const [to, setTo] = useState(hhmm(ev.end))
  const [description, setDescription] = useState(ev.description ?? '')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [pending, setPending] = useState(false)
  const close = () => { if (!pending) onClose() }

  // Keep the original timestamp when its fields are untouched, including repeated DST hours.
  const start = day === firstDay && (ev.allDay || from === hhmm(ev.start)) ? ev.start : `${day}T${ev.allDay ? '00:00' : from}:00`
  const end = lastDay === finalDay && (ev.allDay || to === hhmm(ev.end)) ? ev.end : ev.allDay
    ? `${isoDate(addDays(parseDate(lastDay), 1))}T00:00:00`
    : `${lastDay}T${to}:00`
  const titleChanged = title.trim() !== ev.title
  const descriptionChanged = description !== (ev.description ?? '')
  const dirty = titleChanged || descriptionChanged || start !== ev.start || end !== ev.end
  const problem = lock ?? (!title.trim() ? 'Add a title.' : !day || !lastDay || (!ev.allDay && (!from || !to))
    ? 'Set a start and end.' : !(new Date(end).getTime() > new Date(start).getTime()) ? 'The end must be after the start.' : null)

  const save = async () => {
    if (!dirty || problem || pending || confirmDelete) return
    setPending(true)
    const id = await act(api.editEvent(ev.calendarId, ev.id, {
      ...(titleChanged ? { title: title.trim() } : {}),
      ...(descriptionChanged ? { description } : {}),
      ...(start !== ev.start ? { start } : {}),
      ...(end !== ev.end ? { end } : {})
    }), `Saved in ${ev.calendarName}`)
    setPending(false)
    if (typeof id === 'string') {
      onClose()
      selectBlock(`ev:${ev.calendarId}:${id}`)
    }
  }
  const remove = async () => {
    if (!confirmDelete || lock || pending) return
    setPending(true)
    const ok = await act(api.deleteEvent(ev.calendarId, ev.id).then(() => true), `Deleted from ${ev.calendarName}`)
    setPending(false)
    if (ok) {
      onClose()
      selectBlock(null)
    }
  }

  return (
    <Modal title="Edit event" onClose={close} width="max-w-[520px]">
      <form className="flex flex-col gap-3 p-5 text-[12.5px]" onSubmit={(e) => { e.preventDefault(); void save() }}>
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-[14px] font-semibold">Edit event</h2>
          <Button kind="ghost" title="Close" onClick={close} disabled={pending}><X size={16} /></Button>
        </div>
        <input autoFocus aria-label="Title" value={title} onChange={(e) => setTitle(e.target.value)} className={eventTitleInput} />
        <EventWhen options={ev.allDay && <span className="text-muted">All day</span>}>
          <div className={ev.allDay ? 'contents' : 'flex basis-full flex-wrap gap-2'}>
            <EventField label={ev.allDay ? 'First day' : 'Start date'}>
              <input type="date" value={day} onChange={(e) => {
                const next = e.target.value
                if (next && day && lastDay) {
                  const days = differenceInCalendarDays(parseDate(next), parseDate(day))
                  setLastDay(isoDate(addDays(parseDate(lastDay), days)))
                }
                setDay(next)
              }} className={eventInput} />
            </EventField>
            {!ev.allDay && <EventField label="Starts"><input type="time" value={from} onChange={(e) => setFrom(e.target.value)} className={eventInput} /></EventField>}
          </div>
          <div className={ev.allDay ? 'contents' : 'flex basis-full flex-wrap gap-2'}>
            <EventField label={ev.allDay ? 'Last day' : 'End date'}>
              <input type="date" value={lastDay} onChange={(e) => setLastDay(e.target.value)} className={eventInput} />
            </EventField>
            {!ev.allDay && <EventField label="Ends"><input type="time" value={to} onChange={(e) => setTo(e.target.value)} className={eventInput} /></EventField>}
          </div>
        </EventWhen>
        <EventRow icon={CalendarDays}>
          <div className="flex min-h-9 items-center gap-2"><Dot color={calendar?.color ?? 'var(--color-accent)'} /> {ev.calendarName}</div>
        </EventRow>
        <EventDescription value={description} onChange={setDescription} />
        <p className="text-muted">Changes apply to this occurrence only.</p>
        {problem && <p role="status" className="text-warn">{problem}</p>}
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line pt-3">
          {confirmDelete ? (
            <div className="mr-auto flex flex-wrap items-center gap-1.5">
              <span>Delete this occurrence?</span>
              <Button kind="danger" onClick={remove} disabled={Boolean(lock) || pending}>Yes, delete</Button>
              <Button kind="ghost" onClick={() => setConfirmDelete(false)} disabled={pending}>Keep event</Button>
            </div>
          ) : (
            <Button kind="danger" onClick={() => setConfirmDelete(true)} disabled={Boolean(lock) || pending} className="mr-auto"><Trash2 size={14} /> Delete</Button>
          )}
          <Button kind="ghost" onClick={close} disabled={pending}>Cancel</Button>
          <button type="submit" className={eventSave} disabled={!dirty || Boolean(problem) || pending || confirmDelete}>Save</button>
        </div>
      </form>
    </Modal>
  )
}

const AVAILABILITY_OPTIONS = [
  { value: 'busy', label: 'Busy' },
  { value: 'free', label: 'Free' },
  { value: null, label: 'Calendar default' }
] as const

/** Busy · Free · Calendar default, like Google/Apple's "show as busy/free"; the override lives in Settings, the event is never changed. */
export function EventAvailability({ ev }: { ev: CalEvent }) {
  const state = useStore((s) => s.state)!
  const { value, overridden } = eventAvailability(state, ev)
  const key = `${ev.calendarId}:${ev.id}`
  const selected = overridden ? value : null
  return (
    <div className="mt-4">
      <div className="text-[12px] font-medium text-faint mb-1.5">Show as</div>
      <div className="flex rounded-md border border-line overflow-hidden text-[12px]">
        {AVAILABILITY_OPTIONS.map((o) => (
          <button
            key={o.label}
            onClick={() => act(api.setEventAvailability(key, o.value))}
            className={cx('flex-1 px-2 h-7 border-r border-line last:border-r-0 transition-colors', selected === o.value ? 'bg-accent-btn text-white' : 'hover:bg-sunken text-muted')}
          >
            {o.label}
          </button>
        ))}
      </div>
      <p className="mt-2 text-[11.5px] text-faint">
        {value === 'busy' ? 'Busy · plan around it.' : 'Free · may plan over it.'}
        {overridden ? ' Set here, overriding the calendar.' : ` From the calendar${ev.free ? '' : value === 'free' ? ` (${ev.calendarName} is set to Free)` : ''}.`} The planner never changes the event itself.
      </p>
    </div>
  )
}
