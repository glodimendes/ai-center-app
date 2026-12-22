import type { Timer } from '@shared/record'
import { isoDate } from '@shared/time'
import { areaColor } from '@/lib/areaColor'
import { calendarColor } from '@/lib/util'
import { Dot } from './ui'
import { logFor } from '@/lib/plan'
import type { AppState } from '@shared/api'
import { useStore } from '@/store/app'
import { TimerControl, useNow } from './Timer'

interface Slot {
  eventId?: string
  title: string
  color: string
  calendar?: string
  start: string
  end: string
  init: Partial<Omit<Timer, 'startedAt'>>
}

export function homeSlots(s: AppState, now: Date) {
  const today = isoDate(now)
  const hidden = new Set(s.settings.hiddenCalendars ?? [])
  const ignored = new Set(s.vault.preferences.ignoreCalendars)
  const backing = new Set(s.plan.blocks.map((b) => b.eventId).filter(Boolean))
  const open = new Set(s.vault.tasks.filter((t) => !t.done).map((t) => t.id))
  // Blocks first: when a block and an event run together, the block says what to work on.
  const slots: Slot[] = [
    ...s.plan.blocks
      .filter((b) => b.start.slice(0, 10) === today && !logFor(s, b))
      .map((b) => ({ title: b.title, color: areaColor(s, b.category), start: b.start, end: b.end, init: b.kind === 'break' ? {} : { title: b.title, category: b.category, taskIds: b.chunks.map((c) => c.taskId).filter((id) => open.has(id)) } })),
    ...s.events
      .filter((e) => !e.allDay && !e.plannerBlockId && !backing.has(e.id) && !hidden.has(e.calendarName) && !ignored.has(e.calendarName) && e.start.slice(0, 10) === today)
      .map((e) => ({ eventId: e.id, title: e.title, color: calendarColor(s, e.calendarName, e.calendarId) ?? 'var(--area-slate)', calendar: e.calendarName, start: e.start, end: e.end, init: { title: e.title } }))
  ]
  const at = now.getTime()
  const current = slots.find((x) => new Date(x.start).getTime() <= at && at < new Date(x.end).getTime())
  const next = slots.filter((x) => new Date(x.start).getTime() > at).sort((a, b) => new Date(a.start).getTime() - new Date(b.start).getTime())[0]

  return { current, next }
}

/** What is on now and what comes after it, with the timer beside it. */
export function NowNext() {
  const s = useStore((st) => st.state)!
  const openCalendar = useStore((st) => st.openCalendar)
  const now = useNow()
  const today = isoDate(now)
  const at = now.getTime()
  const { current, next } = homeSlots(s, now)
  const progress = current
    ? (at - new Date(current.start).getTime()) / (new Date(current.end).getTime() - new Date(current.start).getTime())
    : 0

  return (
    <section className="rounded-xl border border-line bg-panel shadow-sm px-[18px] py-4 flex flex-wrap items-center gap-4">
      <button onClick={() => openCalendar(today, 'day')} className="flex-1 min-w-48 text-left grid grid-cols-2 divide-x divide-line">
        <span className="min-w-0 pr-4">
          <span className="block text-[11px] font-semibold uppercase tracking-wide text-faint">
            Now{current && ` · until ${current.end.slice(11, 16)}`}
          </span>
          <span className="mt-1 flex items-center gap-2">
            {current && <Dot color={current.color} />}
            <span className={current ? 'truncate font-semibold' : 'text-muted'}>{current?.title ?? 'Nothing on the calendar'}</span>
          </span>
          {current && <span className="mt-2 block h-1 overflow-hidden rounded-full bg-sunken">
            <span className="block h-full rounded-full" style={{ width: `${progress * 100}%`, background: current.color }} />
          </span>}
        </span>
        <span className="min-w-0 pl-4">
          <span className="block text-[11px] font-semibold uppercase tracking-wide text-faint">
            Next{next && ` · at ${next.start.slice(11, 16)}`}
          </span>
          <span className="mt-1 flex items-center gap-2">
            {next && <Dot color={next.color} />}
            <span className={next ? 'truncate font-semibold' : 'text-muted'}>{next?.title ?? 'Nothing else today'}</span>
          </span>
          {next?.calendar && <span className="block truncate text-[11px] text-muted">{next.calendar}</span>}
        </span>
      </button>
      <TimerControl init={current?.init} />
    </section>
  )
}
