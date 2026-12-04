import type { Timer } from '@shared/record'
import { isoDate } from '@shared/time'
import { logFor } from '@/lib/plan'
import { useStore } from '@/store/app'
import { TimerControl, useNow } from './Timer'

interface Slot {
  title: string
  start: string
  end: string
  init: Partial<Omit<Timer, 'startedAt'>>
}

/** What is on now and what comes after it, with the timer beside it. */
export function NowNext() {
  const s = useStore((st) => st.state)!
  const openCalendar = useStore((st) => st.openCalendar)
  const now = useNow()
  const today = isoDate(now)
  const hidden = new Set(s.settings.hiddenCalendars ?? [])
  const ignored = new Set(s.vault.preferences.ignoreCalendars)
  const backing = new Set(s.plan.blocks.map((b) => b.eventId).filter(Boolean))
  const open = new Set(s.vault.tasks.filter((t) => !t.done).map((t) => t.id))
  // Blocks first: when a block and an event run together, the block says what to work on.
  const slots: Slot[] = [
    ...s.plan.blocks
      .filter((b) => b.start.slice(0, 10) === today && !logFor(s, b))
      .map((b) => ({ title: b.title, start: b.start, end: b.end, init: b.kind === 'break' ? {} : { title: b.title, category: b.category, taskIds: b.chunks.map((c) => c.taskId).filter((id) => open.has(id)) } })),
    ...s.events
      .filter((e) => !e.allDay && !e.plannerBlockId && !backing.has(e.id) && !hidden.has(e.calendarName) && !ignored.has(e.calendarName) && e.start.slice(0, 10) === today)
      .map((e) => ({ title: e.title, start: e.start, end: e.end, init: { title: e.title } }))
  ]
  const at = now.getTime()
  const current = slots.find((x) => new Date(x.start).getTime() <= at && at < new Date(x.end).getTime())
  const next = slots.filter((x) => new Date(x.start).getTime() > at).sort((a, b) => new Date(a.start).getTime() - new Date(b.start).getTime())[0]

  return (
    <section className="rounded-2xl border border-line bg-panel px-5 py-3.5 flex flex-wrap items-center gap-x-6 gap-y-2 text-[12.5px]">
      <button onClick={() => openCalendar(today, 'day')} className="flex-1 min-w-48 text-left flex flex-col gap-0.5">
        <span className="truncate">
          <span className="inline-block w-10 text-faint">Now</span>
          {current ? (
            <>
              <span className="font-medium">{current.title}</span> <span className="text-muted">until {current.end.slice(11, 16)}</span>
            </>
          ) : (
            <span className="text-muted">Nothing on the calendar</span>
          )}
        </span>
        <span className="truncate">
          <span className="inline-block w-10 text-faint">Next</span>
          {next ? (
            <>
              <span className="font-medium">{next.title}</span> <span className="text-muted">at {next.start.slice(11, 16)}</span>
            </>
          ) : (
            <span className="text-muted">Nothing else today</span>
          )}
        </span>
      </button>
      <TimerControl init={current?.init} />
    </section>
  )
}
