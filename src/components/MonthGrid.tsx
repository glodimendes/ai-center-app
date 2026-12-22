import { areaVars, calendarVars } from '@/lib/areaColor'
import { isoDate, parseDate } from '@shared/time'
import type { Task } from '@shared/types'
import { cx } from '@/lib/util'
import type { AllDayItem, GridItem } from './TimeGrid'
import { DueFlag } from './DueFlag'

const SHOWN = 3

interface Props {
  /** The 42 cells, Monday first. */
  days: string[]
  /** Any date of the month shown; other cells are greyed. */
  month: string
  items: GridItem[]
  allDay: AllDayItem[]
  flags: Map<string, Task[]>
  selectedId: string | null
  onSelect: (id: string | null) => void
  onOpenDay: (day: string) => void
  onCreate: (day: string) => void
}

export function MonthGrid({ days, month, items, allDay, flags, selectedId, onSelect, onOpenDay, onCreate }: Props) {
  const current = parseDate(month).getMonth()
  const today = isoDate(new Date())
  return (
    <div className="flex-1 min-h-0 min-w-0 flex flex-col overflow-auto">
      <div className="grid grid-cols-7 border-b border-line">
        {days.slice(0, 7).map((d) => (
          <div key={d} className="py-1.5 text-center text-[12px] text-muted">
            {parseDate(d).toLocaleDateString(undefined, { weekday: 'short' })}
          </div>
        ))}
      </div>
      <div className="flex-1 grid grid-cols-7 grid-rows-6 min-h-[560px]">
        {days.map((d) => {
          const date = parseDate(d)
          const timed = items.filter((i) => i.start.slice(0, 10) <= d && i.end > `${d}T00:00:00` && !i.dim).sort((a, b) => a.start.localeCompare(b.start))
          const whole = allDay.filter((a) => a.day === d)
          const due = flags.get(d) ?? []
          const total = whole.length + due.length + timed.length
          const room = total > SHOWN + 1 ? SHOWN : total
          // A day with many deadlines still shows what happens in it: they take one line before the rest.
          const wholeShown = whole.slice(0, room)
          const timedShown = timed.slice(0, Math.max(0, room - wholeShown.length - Math.min(1, due.length)))
          const dueShown = due.slice(0, room - wholeShown.length - timedShown.length)
          return (
            <div key={d} onClick={() => onCreate(d)} className={cx('min-w-0 overflow-hidden border-b border-r border-line/70 px-0.5 pb-1 flex flex-col gap-0.5', date.getMonth() !== current && 'bg-sunken/50')}>
              <div className="flex justify-center pt-1">
                <button
                  onClick={(e) => (e.stopPropagation(), onOpenDay(d))}
                  className={cx('min-w-6 h-6 px-1 rounded-full text-[12px]', d === today ? 'bg-accent-btn text-white font-semibold' : 'hover:bg-hover', date.getMonth() !== current && d !== today && 'text-faint')}
                  title="Open this day"
                >
                  {date.getDate()}
                </button>
              </div>
              {wholeShown.map((a, i) => (
                <div key={i} className="truncate text-[11px] px-1.5 rounded" style={{ ...calendarVars(a.color), background: 'var(--a-soft)', color: 'var(--a-ink)' }} title={a.title}>
                  {a.title}
                </div>
              ))}
              {dueShown.map((t) => (
                <DueFlag key={t.id} task={t} />
              ))}
              {timedShown.map((i) => (
                <button
                  key={i.id}
                  onClick={(e) => (e.stopPropagation(), onSelect(i.id))}
                  className={cx('w-full flex items-center gap-1 px-1 rounded text-[11px] text-left', selectedId === i.id ? 'bg-accent-soft ring-1 ring-accent' : 'hover:bg-hover')}
                  style={{ ...(i.calendarEvent ? calendarVars(i.color) : areaVars(i.hue)), background: 'var(--a-soft)', color: 'var(--a-ink)' }}
                  title={`${i.start.slice(11, 16)} ${i.title}`}
                >
                  <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: 'var(--a)' }} />
                  <span className="text-muted tabular-nums @max-4xl:hidden">{i.start.slice(11, 16)}</span>
                  <span className={cx('truncate', i.done && 'line-through text-muted')}>{i.title}</span>
                </button>
              ))}
              {total > room && (
                <button onClick={(e) => (e.stopPropagation(), onOpenDay(d))} className="self-start px-1 text-[11px] text-muted hover:text-ink">
                  {total - room} more
                </button>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
