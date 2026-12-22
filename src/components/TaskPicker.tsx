import { useEffect, useId, useRef, useState } from 'react'
import { Search } from 'lucide-react'
import { fmtDuration } from '@shared/time'
import type { Task } from '@shared/types'
import { areaColor } from '@/lib/areaColor'
import { useStore } from '@/store/app'
import { cx, plainTitle, relDay } from '@/lib/util'
import { Dot } from './ui'

const due = (iso: string) => {
  const when = relDay(iso.slice(0, 10))
  return when.endsWith('overdue') ? when : `Due ${when}`
}

/**
 * A search field with its matches below. Typing highlights the first, arrows move, Enter adds it;
 * Enter with nothing highlighted is left to the form.
 */
export function TaskPicker({ query, onQuery, matches, onPick, autoFocus }: { query: string; onQuery: (q: string) => void; matches: Task[]; onPick: (t: Task) => void; autoFocus?: boolean }) {
  const state = useStore((s) => s.state)!
  const id = useId()
  const [active, setActive] = useState(-1)
  const list = useRef<HTMLDivElement>(null)
  const at = Math.min(active, matches.length - 1)
  const pick = (t: Task) => {
    onPick(t)
    onQuery('')
    setActive(-1)
  }
  useEffect(() => {
    list.current?.children[at]?.scrollIntoView({ block: 'nearest' })
  }, [at])

  return (
    <div>
      <div className="flex items-center gap-2 h-8 px-2 rounded-md border border-line bg-bg focus-within:border-accent">
        <Search size={13} className="shrink-0 text-faint" />
        <input
          autoFocus={autoFocus}
          role="combobox"
          aria-label="Task"
          aria-expanded={matches.length > 0}
          aria-controls={id}
          aria-activedescendant={at >= 0 ? `${id}-${at}` : undefined}
          className="flex-1 min-w-0 bg-transparent text-[13px] outline-none! shadow-none!"
          placeholder="Search tasks…"
          value={query}
          onChange={(e) => {
            onQuery(e.target.value)
            setActive(e.target.value ? 0 : -1)
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault()
              setActive(Math.max(0, Math.min(matches.length - 1, at + (e.key === 'ArrowDown' ? 1 : -1))))
            } else if (e.key === 'Enter' && (at >= 0 || query)) {
              e.preventDefault()
              if (matches[at]) pick(matches[at])
            }
          }}
        />
      </div>
      <div ref={list} id={id} role="listbox" aria-label="Tasks for this slot" className="mt-1 max-h-[152px] overflow-y-auto rounded-md border border-line divide-y divide-line">
        {matches.map((t, i) => (
          <div
            key={t.id}
            id={`${id}-${i}`}
            role="option"
            aria-selected={i === at}
            // preventDefault keeps the focus in the search field.
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => pick(t)}
            className={cx('flex items-center gap-2 px-2.5 min-h-[30px] cursor-pointer', i === at ? 'bg-accent-soft' : 'hover:bg-hover')}
          >
            <Dot color={areaColor(state, t.category)} />
            <span className={cx('flex-1 min-w-0 truncate', i === at && 'font-semibold')}>{plainTitle(t)}</span>
            <span className="shrink-0 text-[11px] text-faint">{[t.due && due(t.due), t.estimateMin && `~${fmtDuration(t.estimateMin)}`].filter(Boolean).join(' · ')}</span>
          </div>
        ))}
        {!matches.length && <div className="px-2.5 py-1.5 text-faint">No tasks match.</div>}
      </div>
    </div>
  )
}
