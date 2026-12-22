import { areaVars, calendarVars } from '@/lib/areaColor'
import { isoDate, parseDate } from '@shared/time'
import type { Task } from '@shared/types'
import { cx } from '@/lib/util'
import type { AllDayItem, GridItem } from './TimeGrid'
import { DueFlag } from './DueFlag'
import { Empty } from './ui'

interface Props {
  days: string[]
  items: GridItem[]
  allDay: AllDayItem[]
  flags: Map<string, Task[]>
  selectedId: string | null
  onSelect: (id: string | null) => void
  onOpenDay: (day: string) => void
}

/** The coming days as a list; empty ones are left out. */
export function Agenda({ days, items, allDay, flags, selectedId, onSelect, onOpenDay }: Props) {
  const today = isoDate(new Date())
  const rows = days
    .map((d) => ({
      day: d,
      timed: items.filter((i) => i.start.slice(0, 10) <= d && i.end > `${d}T00:00:00` && !i.dim).sort((a, b) => a.start.localeCompare(b.start)),
      whole: allDay.filter((a) => a.day === d),
      due: flags.get(d) ?? []
    }))
    .filter((r) => r.timed.length || r.whole.length || r.due.length)
  return (
    <div className="flex-1 min-h-0 min-w-0 overflow-y-auto px-6 @max-3xl:px-3 py-2">
      {!rows.length && <Empty>Nothing on the calendar in these {days.length} days.</Empty>}
      {rows.map((r) => (
        <div key={r.day} className="flex gap-4 py-3 border-b border-line/60">
          <button onClick={() => onOpenDay(r.day)} className={cx('w-24 shrink-0 text-left self-start hover:underline', r.day === today && 'text-accent')}>
            <div className="text-[17px] font-semibold leading-tight">{parseDate(r.day).getDate()}</div>
            <div className="text-[11.5px] text-muted">{parseDate(r.day).toLocaleDateString(undefined, { weekday: 'short', month: 'short' })}</div>
          </button>
          <div className="flex-1 min-w-0 flex flex-col gap-0.5">
            {r.whole.map((a, i) => (
              <div key={i} className="flex items-center gap-3 px-2 py-0.5 text-[12.5px]">
                <span className="w-2 h-2 rounded-full shrink-0" style={{ background: a.color }} />
                <span className="w-24 shrink-0 text-muted">All day</span>
                <span className="truncate">{a.title}</span>
              </div>
            ))}
            {r.timed.map((i) => (
              <button key={i.id} onClick={() => onSelect(i.id)} className={cx('flex items-center gap-3 px-2 py-0.5 rounded text-left text-[12.5px]', selectedId === i.id ? 'bg-accent-soft' : 'hover:bg-sunken')}>
                <span className="w-2 h-2 rounded-full shrink-0" style={{ ...(i.calendarEvent ? calendarVars(i.color) : areaVars(i.hue)), background: 'var(--a)' }} />
                <span className="w-24 shrink-0 text-muted tabular-nums">
                  {i.start.slice(11, 16)}–{i.end.slice(11, 16)}
                </span>
                <span className={cx('truncate', i.done && 'line-through text-muted')}>{i.title}</span>
              </button>
            ))}
            {r.due.map((t) => (
              <DueFlag key={t.id} task={t} />
            ))}
          </div>
        </div>
      ))}
    </div>
  )
}
