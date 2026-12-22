import { useEffect, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { isoDate, parseDate } from '@shared/time'
import { monthCells, shiftDate } from '@/lib/calendar'
import { cx } from '@/lib/util'

/** Small month for jumping around; `range` is what the main calendar shows. */
export function MiniMonth({ selected, range, onPick }: { selected: string; range: string[]; onPick: (day: string) => void }) {
  const [month, setMonth] = useState(selected)
  useEffect(() => setMonth(selected), [selected])
  const days = monthCells(month)
  const current = parseDate(month).getMonth()
  const today = isoDate(new Date())
  // A month view covers the whole grid; shading it all says nothing.
  const shaded = new Set(range.length > 1 && range.length <= 14 ? range : [])
  return (
    <div className="select-none">
      <div className="flex items-center gap-1 pb-1">
        <span className="flex-1 text-[12.5px] font-semibold pl-1">{parseDate(month).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</span>
        <button onClick={() => setMonth(shiftDate('month', month, -1))} className="hit p-1 rounded text-muted hover:bg-sunken" title="Previous month">
          <ChevronLeft size={13} />
        </button>
        <button onClick={() => setMonth(shiftDate('month', month, 1))} className="hit p-1 rounded text-muted hover:bg-sunken" title="Next month">
          <ChevronRight size={13} />
        </button>
      </div>
      <div className="grid grid-cols-7 text-center">
        {days.slice(0, 7).map((d) => (
          <div key={d} className="text-[10px] text-faint py-0.5">
            {parseDate(d).toLocaleDateString(undefined, { weekday: 'narrow' })}
          </div>
        ))}
        {days.map((d) => {
          const date = parseDate(d)
          return (
            <div key={d} className={cx('flex justify-center', shaded.has(d) && 'bg-accent-soft')}>
              <button
                onClick={() => onPick(d)}
                className={cx(
                  'w-6 h-6 rounded-full text-[11px]',
                  date.getMonth() !== current && 'text-faint',
                  d === today ? 'bg-accent-btn text-white font-semibold' : d === selected ? 'ring-1 ring-accent' : 'hover:bg-sunken'
                )}
              >
                {date.getDate()}
              </button>
            </div>
          )
        })}
      </div>
    </div>
  )
}
