import type { AreaHue } from '@shared/areaHue'
import { areaVars, calendarVars } from '@/lib/areaColor'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { fmtHM, localISO, minutesOfDay, parseDate } from '@shared/time'
import { aheadOf, cityOf, clockIn, currentZone, instantIn, sameZone, zoneColumns, zoneOn } from '@shared/zones'
import type { Task } from '@shared/types'
import { useStore } from '@/store/app'
import { cx } from '@/lib/util'
import { DueFlag } from './DueFlag'
import { clickSlot, dragItem, refuseDrag } from '@/lib/gridDrag'
import { gridTone } from '@/lib/gridTone'
import { Plus } from 'lucide-react'

export interface GridItem {
  id: string
  start: string
  end: string
  title: string
  subtitle?: ReactNode
  color: string
  hue?: AreaHue
  calendarEvent?: boolean
  /** 'solid' = planner block, 'outline' = calendar event, 'dashed' = proposed/unsynced, 'record' = time logged in the app only. */
  look: 'solid' | 'outline' | 'dashed' | 'record'
  draggable?: boolean
  /** Why it can't be dragged: said when someone tries. */
  lock?: string
  dim?: boolean
  /** Logged: struck through in the lists, as a finished task. */
  done?: boolean
  /** Time was spent here (logged or recorded): a check and the time. */
  logged?: boolean
  badge?: ReactNode
  /** Tasks dragged from the list may be dropped onto this item (onDropTaskOnBlock). */
  acceptsTasks?: boolean
}

export interface AllDayItem {
  day: string
  title: string
  color: string
}

interface Props {
  days: string[]
  items: GridItem[]
  allDay?: AllDayItem[]
  /** Deadlines, shown in the all-day row under their day. */
  flags?: Map<string, Task[]>
  startHour?: number
  endHour?: number
  selectedId?: string | null
  onSelect?: (id: string | null) => void
  /** Dragging a block (whole block, or its bottom edge to change the duration). */
  onMove?: (id: string, start: string, end: string) => void
  onDropTask?: (taskId: string, start: string) => void
  onDropTaskOnBlock?: (taskId: string, blockId: string) => void
  onDayClick?: (day: string) => void
  /** Drag on empty time to draw a new block. */
  onCreate?: (start: string, end: string) => void
  /** A plain click on empty time, with nothing selected or open to put away. */
  onSlot?: (start: string, end: string) => void
  /** The slot being filled in, outlined while its form is open. */
  slot?: { start: string; end: string } | null
  /** Short labels under a day's date (e.g. a day rule). */
  dayBadges?: Record<string, string[]>
  /** When given, days outside it are dimmed (the dates a plan preview is about). */
  focusDays?: string[]
}

const HOUR_PX = 48
/** Width of one hour column when there are several zones. */
const ZONE_PX = 48
/** Below this, day columns stop shrinking and the week scrolls sideways. */
const MIN_COL_PX = 88
const SNAP = 15

interface Placed extends GridItem {
  top: number
  height: number
  col: number
  cols: number
}

/** Side-by-side layout for overlapping items within one day. */
function layout(items: GridItem[], startHour: number): Placed[] {
  const sorted = [...items].sort((a, b) => a.start.localeCompare(b.start) || b.end.localeCompare(a.end))
  const out: Placed[] = []
  let cluster: Placed[] = []
  let clusterEnd = 0
  const flush = () => {
    const cols = Math.max(1, ...cluster.map((p) => p.col + 1))
    cluster.forEach((p) => (p.cols = cols))
    out.push(...cluster)
    cluster = []
  }
  for (const it of sorted) {
    const s = minutesOfDay(new Date(it.start))
    const e = Math.max(s + 15, minutesOfDay(new Date(it.end)) || 24 * 60)
    if (cluster.length && s >= clusterEnd) flush()
    const used = new Set(cluster.filter((p) => (p.top + p.height) / HOUR_PX * 60 + startHour * 60 > s).map((p) => p.col))
    let col = 0
    while (used.has(col)) col++
    cluster.push({ ...it, top: ((s - startHour * 60) / 60) * HOUR_PX, height: Math.max(18, ((e - s) / 60) * HOUR_PX - 2), col, cols: 1 })
    clusterEnd = Math.max(clusterEnd, e)
  }
  flush()
  return out
}

export function TimeGrid({ days, items, allDay = [], flags, startHour = 0, endHour = 24, selectedId, onSelect, onMove, onDropTask, onDropTaskOnBlock, onDayClick, onCreate, onSlot, slot, dayBadges, focusDays }: Props) {
  const scroller = useRef<HTMLDivElement>(null)
  const cols = useRef<HTMLDivElement>(null)
  const [drag, setDrag] = useState<{ id: string; dy: number; dDay: number; resize: boolean } | null>(null)
  const [dropHint, setDropHint] = useState<{ day: number; min: number } | null>(null)
  const [dropOn, setDropOn] = useState<string | null>(null)
  const [drawing, setDrawing] = useState<{ day: number; a: number; b: number } | null>(null)
  const [now, setNow] = useState(new Date())
  const hours = Array.from({ length: endHour - startHour }, (_, i) => startHour + i)
  const saved = useStore((st) => st.state?.settings.zones)
  // One hour column serves every day shown, so it follows today (else the first day), in that date's zone.
  const refDay = days.includes(localISO(now).slice(0, 10)) ? localISO(now).slice(0, 10) : days[0]
  const home = zoneOn(refDay)
  const { own, extra } = zoneColumns(saved ?? [], home)
  const gutter = extra.length ? (extra.length + 1) * ZONE_PX : 56
  const instant = (day: string, hour: number) => instantIn(`${day}T${fmtHM(hour * 60)}:00`, zoneOn(day))
  // Days whose clock or difference isn't that of the column (a trip, a daylight-saving change) say so under their date.
  const shifted = (day: string) => {
    if (!sameZone(zoneOn(day), home)) return [`${cityOf(zoneOn(day))} time`]
    return extra.flatMap((z) => {
      const ahead = aheadOf(z.zone, instant(day, 12), home)
      if (ahead === aheadOf(z.zone, instant(refDay, 12), home)) return []
      const h = Math.abs(ahead) / 60
      return [`${z.label} ${ahead < 0 ? '−' : '+'}${h}h`]
    })
  }
  const zoneNames = extra.length > 0 && (
    <>
      {[...extra, own].map(({ zone, label }, i) => (
        <div key={`${zone}${i}`} className="truncate text-center text-[10px] font-medium text-muted px-0.5" style={{ width: ZONE_PX }} title={zone}>
          {label}
        </div>
      ))}
    </>
  )

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60_000)
    return () => clearInterval(t)
  }, [])

  useEffect(() => {
    // Scroll to an hour before now (or 8:00) on mount.
    const h = Math.max(startHour, Math.min(now.getHours() - 1, endHour - 6))
    scroller.current?.scrollTo({ top: (h - startHour) * HOUR_PX })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const minuteAt = (clientY: number) => {
    const rect = cols.current!.getBoundingClientRect()
    const min = ((clientY - rect.top) / HOUR_PX) * 60 + startHour * 60
    return Math.max(startHour * 60, Math.min(endHour * 60 - SNAP, Math.round(min / SNAP) * SNAP))
  }

  const startDrag = (e: React.PointerEvent, item: GridItem, resize = false) => {
    if (!item.draggable || !onMove || e.button !== 0) return
    e.preventDefault()
    e.stopPropagation()
    dragItem(window, e, item, {
      resize,
      hourPx: HOUR_PX,
      snap: SNAP,
      colWidth: cols.current!.getBoundingClientRect().width / days.length,
      preview: setDrag,
      select: (id) => onSelect?.(id),
      move: onMove
    })
  }

  /** Drag on an empty part of a day column: draws a new block (snapped to 15 min). A plain click asks for that slot, or only deselects. */
  const startDraw = (e: React.PointerEvent, di: number) => {
    if (!onCreate || e.button !== 0 || e.target !== e.currentTarget) return
    // A click that puts a selection or a popover away does nothing else.
    const busy = Boolean(selectedId) || Boolean(document.querySelector('[data-popover]'))
    const raw = ((e.clientY - cols.current!.getBoundingClientRect().top) / HOUR_PX) * 60 + startHour * 60
    const from = { x: e.clientX, y: e.clientY }
    let moved = false
    const a = minuteAt(e.clientY)
    let b = a
    const at = (min: number) => {
      const d = parseDate(days[di])
      d.setMinutes(min)
      return localISO(d)
    }
    const onMoveEv = (ev: PointerEvent) => {
      if (Math.abs(ev.clientX - from.x) > 3 || Math.abs(ev.clientY - from.y) > 3) moved = true
      b = minuteAt(ev.clientY)
      setDrawing({ day: di, a, b })
    }
    const onUp = () => {
      window.removeEventListener('pointermove', onMoveEv)
      window.removeEventListener('pointerup', onUp)
      setDrawing(null)
      const s = Math.min(a, b)
      const en = Math.max(a, b)
      if (en - s >= SNAP) return onCreate(at(s), at(en))
      if (moved || busy || !onSlot) return
      const c = clickSlot(raw)
      onSlot(at(c.from), at(c.to))
    }
    window.addEventListener('pointermove', onMoveEv)
    window.addEventListener('pointerup', onUp)
  }

  const todayIdx = days.indexOf(localISO(now).slice(0, 10))
  const nowTop = ((minutesOfDay(now) - startHour * 60) / 60) * HOUR_PX

  return (
    <div ref={scroller} className="flex-1 min-h-0 min-w-0 overflow-auto relative" onMouseDown={(e) => e.target === e.currentTarget && onSelect?.(null)}>
      <div style={{ minWidth: days.length > 1 ? gutter + days.length * MIN_COL_PX : undefined }}>
        <div className="sticky top-0 z-30 bg-bg">
          {days.length === 1 && !sameZone(zoneOn(days[0]), currentZone()) && (
            <div className="border-b border-line py-1 text-center text-[11px] text-warn">Planned trip: shown in {cityOf(zoneOn(days[0]))} time</div>
          )}
          <div className="flex border-b border-line">
              <div className="shrink-0 sticky left-0 bg-bg flex items-end pb-1" style={{ width: gutter }}>
                {zoneNames}
              </div>
              {days.map((d, i) => {
                const date = parseDate(d)
                return (
                  <button key={d} onClick={() => onDayClick?.(d)} className={cx('flex-1 min-w-0 py-2 text-center hover:bg-sunken', focusDays && !focusDays.includes(d) && 'opacity-40')}>
                    <div className={cx('text-[12px] ', i === todayIdx ? 'text-accent font-semibold' : 'text-muted')}>
                      {date.toLocaleDateString(undefined, { weekday: 'short' })}
                    </div>
                    <div className={cx('mx-auto grid size-[30px] place-items-center text-[16px] font-semibold', i === todayIdx && 'rounded-full bg-accent-btn text-white')}>{date.getDate()}</div>
                    {[...(dayBadges?.[d] ?? []), ...shifted(d)].map((b) => (
                      <div key={b} className="mx-1 truncate text-[10px] text-warn" title={b}>
                        {b}
                      </div>
                    ))}
                  </button>
                )
              })}
          </div>
          {(allDay.length > 0 || Boolean(flags?.size)) && (
            <div className="flex border-b border-line py-1 max-h-28 overflow-y-auto">
              <div className="shrink-0 sticky left-0 bg-bg" style={{ width: gutter }} />
              {days.map((d) => (
                <div key={d} className="flex-1 min-w-0 px-0.5 flex flex-col gap-0.5">
                  {allDay
                    .filter((a) => a.day === d)
                    .map((a, i) => (
                      <div key={i} className="shrink-0 truncate text-[11px] px-1.5 rounded" style={{ ...calendarVars(a.color), background: 'var(--a-soft)', color: 'var(--a-ink)' }}>
                        {a.title}
                      </div>
                    ))}
                  {flags?.get(d)?.map((t) => <DueFlag key={t.id} task={t} />)}
                </div>
              ))}
            </div>
          )}
        </div>
        <div className="flex relative" style={{ height: hours.length * HOUR_PX }}>
          <div className="shrink-0 sticky left-0 z-[25] bg-bg" style={{ width: gutter }}>
            {hours.map((h) => (
              <div key={h} className="absolute right-2 text-[10.5px] text-faint -translate-y-1/2" style={{ top: (h - startHour) * HOUR_PX }}>
                {h > startHour ? fmtHM(h * 60) : ''}
              </div>
            ))}
            {extra.map((z, i) =>
              hours.map((h) => {
                if (h === startHour) return null
                const c = clockIn(z.zone, instant(refDay, h), home)
                return (
                  <div key={`${i}-${h}`} className="absolute text-center text-[10.5px] text-faint/80 -translate-y-1/2" style={{ top: (h - startHour) * HOUR_PX, left: i * ZONE_PX, width: ZONE_PX }}>
                    {c.time}
                    {c.dayShift !== 0 && <sup title={c.dayShift > 0 ? 'Next day there' : 'Previous day there'}>{c.dayShift > 0 ? '+1' : '−1'}</sup>}
                  </div>
                )
              })
            )}
          </div>
          <div ref={cols} className="flex-1 flex relative">
            {hours.map((h) => (
              <div key={h} className="absolute left-0 right-0 border-t border-grid" style={{ top: (h - startHour) * HOUR_PX }} />
            ))}
            {days.map((d, di) => {
              const dayItems = items.filter((it) => it.start.slice(0, 10) === d || (new Date(it.start) < parseDate(d) && new Date(it.end) > parseDate(d)))
              const placed = layout(
                dayItems.map((it) => (it.start.slice(0, 10) === d ? it : { ...it, start: localISO(parseDate(d)) })),
                startHour
              )
              return (
                <div
                  key={d}
                  className={cx('flex-1 min-w-0 relative border-l border-grid', di !== todayIdx && [0, 6].includes(parseDate(d).getDay()) && 'bg-weekend', focusDays && !focusDays.includes(d) && 'opacity-40')}
                  onMouseDown={(e) => e.target === e.currentTarget && onSelect?.(null)}
                  onPointerDown={(e) => startDraw(e, di)}
                  style={onCreate ? { cursor: 'crosshair' } : undefined}
                  onDragOver={(e) => {
                    if (!onDropTask || !e.dataTransfer.types.includes('application/x-task')) return
                    e.preventDefault()
                    setDropHint({ day: di, min: minuteAt(e.clientY) })
                  }}
                  onDragLeave={() => setDropHint(null)}
                  onDrop={(e) => {
                    const taskId = e.dataTransfer.getData('application/x-task')
                    setDropHint(null)
                    if (!taskId || !onDropTask) return
                    const min = minuteAt(e.clientY)
                    const date = parseDate(d)
                    date.setMinutes(min)
                    onDropTask(taskId, localISO(date))
                  }}
                >
                  {drawing?.day === di && Math.abs(drawing.b - drawing.a) >= SNAP && (
                    <div
                      className="absolute left-1 right-1 rounded-md border-2 border-dashed border-accent bg-accent-soft/60 z-20 pointer-events-none px-1.5 py-1 text-[11px] text-accent font-medium"
                      style={{ top: ((Math.min(drawing.a, drawing.b) - startHour * 60) / 60) * HOUR_PX, height: (Math.abs(drawing.b - drawing.a) / 60) * HOUR_PX }}
                    >
                      New {fmtHM(Math.min(drawing.a, drawing.b))}–{fmtHM(Math.max(drawing.a, drawing.b))}
                    </div>
                  )}
                  {slot?.start.slice(0, 10) === d && (
                    <div
                      className="absolute left-0.5 right-0.5 z-20 pointer-events-none flex items-start gap-1 rounded-slot border-[1.5px] border-accent px-1.5 py-1 text-[11px] font-medium text-accent"
                      style={{ top: (minutesOfDay(new Date(slot.start)) / 60 - startHour) * HOUR_PX, height: Math.max(18, (((new Date(slot.end).getTime() - new Date(slot.start).getTime()) / 3600_000) * HOUR_PX) - 2) }}
                    >
                      <Plus size={11} className="shrink-0 mt-px" />
                      <span className="min-w-0 truncate">
                        {fmtHM(minutesOfDay(new Date(slot.start)))}–{fmtHM(minutesOfDay(new Date(slot.end)))}
                      </span>
                    </div>
                  )}
                  {dropHint?.day === di && (
                    <div className="absolute left-1 right-1 h-0.5 bg-accent z-20" style={{ top: ((dropHint.min - startHour * 60) / 60) * HOUR_PX }}>
                      <span className="absolute -top-2.5 left-0 text-[10px] bg-accent-btn text-white px-1 rounded">{fmtHM(dropHint.min)}</span>
                    </div>
                  )}
                  {placed.map((p) => {
                    const dragging = drag?.id === p.id
                    const offset = dragging && !drag.resize ? (drag.dy / 60) * HOUR_PX : 0
                    const grow = dragging && drag.resize ? (drag.dy / 60) * HOUR_PX : 0
                    const width = 100 / p.cols
                    const tone = gridTone(p)
                    const time = `${fmtHM(minutesOfDay(new Date(p.start)))}–${fmtHM((minutesOfDay(new Date(p.end)) + (dragging && drag.resize ? drag.dy : 0) + 1440) % 1440)}${p.logged ? ' logged' : ''}`
                    const takes = Boolean(p.acceptsTasks && onDropTaskOnBlock)
                    const isTask = (e: React.DragEvent) => takes && e.dataTransfer.types.includes('application/x-task')
                    return (
                      <div
                        key={p.id}
                        // stopPropagation: a drop on a block must not also schedule the task at that time in the column.
                        onDragOver={(e) => {
                          if (!isTask(e)) return
                          e.preventDefault()
                          e.stopPropagation()
                          setDropHint(null)
                          setDropOn(p.id)
                        }}
                        onDragLeave={() => setDropOn((x) => (x === p.id ? null : x))}
                        onDrop={(e) => {
                          if (!isTask(e)) return
                          e.preventDefault()
                          e.stopPropagation()
                          setDropOn(null)
                          const taskId = e.dataTransfer.getData('application/x-task')
                          if (taskId) onDropTaskOnBlock!(taskId, p.id)
                        }}
                        onPointerDown={(e) => (p.draggable ? startDrag(e, p) : p.lock && onMove ? refuseDrag(window, e, p.lock, useStore.getState().toast) : undefined)}
                        title={p.lock}
                        onClick={() => !p.draggable && onSelect?.(p.id)}
                        className={cx(
                          'absolute rounded-slot px-[7px] py-1 overflow-hidden text-[11.5px] leading-tight border',
                          p.draggable ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer',
                          (p.look === 'dashed' || tone === 'proposal') && 'border-dashed',
                          selectedId === p.id && 'ring-2 ring-accent shadow-pop z-10',
                          dropOn === p.id && 'ring-2 ring-accent ring-offset-1 z-20',
                          dragging && 'z-20 shadow-lg opacity-90',
                          p.dim && !p.logged && 'opacity-55'
                        )}
                        style={{
                          top: p.top + offset,
                          height: Math.max(18, p.height + grow),
                          left: `calc(${p.col * width}% + 2px)`,
                          width: `calc(${width}% - 4px)`,
                          transform: dragging && drag.dDay ? `translateX(${drag.dDay * 100 * p.cols}%)` : undefined,
                          ...(p.calendarEvent ? calendarVars(p.color) : areaVars(p.hue)),
                          ...(tone === 'event'
                            ? { background: 'var(--a-soft)', color: 'var(--a-ink)', borderColor: 'color-mix(in srgb, var(--a) 28%, var(--color-panel))' }
                            : tone === 'proposal'
                              ? { background: 'color-mix(in srgb, var(--color-accent-soft) 70%, transparent)', borderColor: 'var(--color-accent)', borderWidth: 1.5 }
                              : tone === 'open'
                                ? { background: 'transparent', color: 'var(--color-muted)', borderColor: 'var(--color-line-strong)' }
                                : { background: 'var(--color-block)', borderColor: p.look === 'dashed' ? 'var(--color-line-strong)' : 'transparent', borderLeft: '3px solid var(--a)' })
                        }}
                      >
                        <div className="flex items-start gap-1">
                          <div className="font-semibold truncate flex-1 min-w-0">
                            {p.logged && <span className="text-ok">✓ </span>}
                            {p.title}
                          </div>
                          {/* A short block has one line: the time keeps its place and the title gives way. */}
                          {p.logged && p.height <= 30 && <span className="shrink-0 text-[10.5px] text-ok">{time}</span>}
                          {!p.logged && p.badge}
                        </div>
                        {p.height > 30 && <div className={cx('text-[10.5px] truncate', p.logged ? 'text-ok' : 'text-muted')}>{time}</div>}
                        {p.height > 46 && p.subtitle && <div className="text-muted text-[10.5px] mt-0.5 line-clamp-3">{p.subtitle}</div>}
                        {p.draggable && onMove && (
                          <div onPointerDown={(e) => startDrag(e, p, true)} className="absolute left-0 right-0 bottom-0 h-1.5 cursor-ns-resize" title="Drag to change the duration" />
                        )}
                      </div>
                    )
                  })}
                  {di === todayIdx && nowTop > 0 && (
                    <div className="absolute left-0 right-0 h-0.5 bg-[image:var(--gradient-accent)] z-10 pointer-events-none" style={{ top: nowTop }}>
                      <div className="absolute -left-1 -top-1 size-2.5 rounded-full bg-accent ring-[3px] ring-bg" />
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      </div>
    </div>
  )
}
