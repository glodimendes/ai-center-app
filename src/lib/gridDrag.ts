import { addDays, localISO } from '@shared/time'

/** The pointer gestures of the time grid's items, apart from its JSX so tests can drive them. */

interface Pointer {
  button: number
  clientX: number
  clientY: number
}

interface PointerSource {
  addEventListener(type: 'pointermove' | 'pointerup', fn: (e: Pointer) => void): void
  removeEventListener(type: 'pointermove' | 'pointerup', fn: (e: Pointer) => void): void
}

export interface Drag {
  id: string
  dy: number
  dDay: number
  resize: boolean
}

/** A plain click on empty time asks for an hour from the half hour clicked, inside the same day. */
export function clickSlot(minute: number): { from: number; to: number } {
  const from = Math.max(0, Math.min(23 * 60, Math.floor(minute / 30) * 30))
  return { from, to: Math.min(24 * 60 - 15, from + 60) }
}

/** Follows a drag that started on an item: a click selects it, a drag moves it (or, from its bottom edge, resizes it). */
export function dragItem(
  target: PointerSource,
  from: Pointer,
  item: { id: string; start: string; end: string },
  o: { resize: boolean; hourPx: number; snap: number; colWidth: number; preview: (d: Drag | null) => void; select: (id: string) => void; move: (id: string, start: string, end: string) => void }
) {
  const length = (new Date(item.end).getTime() - new Date(item.start).getTime()) / 60_000
  const delta = (ev: Pointer) => {
    const dy = Math.round(((ev.clientY - from.clientY) / o.hourPx) * 60 / o.snap) * o.snap
    // Resizing keeps at least one snap step.
    return { dy: o.resize ? Math.max(o.snap - length, dy) : dy, dDay: o.resize ? 0 : Math.round((ev.clientX - from.clientX) / o.colWidth) }
  }
  let moved = false
  const onMove = (ev: Pointer) => {
    if (Math.abs(ev.clientY - from.clientY) > 3 || Math.abs(ev.clientX - from.clientX) > 3) moved = true
    o.preview({ id: item.id, ...delta(ev), resize: o.resize })
  }
  const onUp = (ev: Pointer) => {
    target.removeEventListener('pointermove', onMove)
    target.removeEventListener('pointerup', onUp)
    o.preview(null)
    if (!moved) return o.select(item.id)
    const { dy, dDay } = delta(ev)
    if (!dy && !dDay) return
    const later = (iso: string) => new Date(new Date(iso).getTime() + dy * 60_000)
    if (o.resize) return o.move(item.id, item.start, localISO(later(item.end)))
    o.move(item.id, localISO(addDaysKeep(later(item.start), dDay)), localISO(addDaysKeep(later(item.end), dDay)))
  }
  target.addEventListener('pointermove', onMove)
  target.addEventListener('pointerup', onUp)
}

/**
 * Follows a press on empty time. The pointer's travel decides between a click and a draw before the snapped ends are read:
 * a still click near a snap boundary can change them by a jitter of one pixel.
 */
export function drawItem(
  target: PointerSource,
  from: Pointer,
  o: { snap: number; minuteAt: (clientY: number) => number; preview: (d: { a: number; b: number } | null) => void; draw: (from: number, to: number) => void; click: () => void }
) {
  const a = o.minuteAt(from.clientY)
  let b = a
  let moved = false
  const onMove = (ev: Pointer) => {
    if (Math.abs(ev.clientY - from.clientY) > 3 || Math.abs(ev.clientX - from.clientX) > 3) moved = true
    if (!moved) return
    b = o.minuteAt(ev.clientY)
    o.preview({ a, b })
  }
  const onUp = () => {
    target.removeEventListener('pointermove', onMove)
    target.removeEventListener('pointerup', onUp)
    o.preview(null)
    if (!moved) return o.click()
    if (Math.abs(b - a) >= o.snap) o.draw(Math.min(a, b), Math.max(a, b))
  }
  target.addEventListener('pointermove', onMove)
  target.addEventListener('pointerup', onUp)
}

/** A drag on something locked says why instead of doing nothing. */
export function refuseDrag(target: PointerSource, from: Pointer, reason: string, say: (reason: string) => void) {
  if (from.button !== 0) return
  const { clientX, clientY } = from
  const onMove = (ev: Pointer) => {
    if (Math.abs(ev.clientX - clientX) <= 3 && Math.abs(ev.clientY - clientY) <= 3) return
    stop()
    say(reason)
  }
  const stop = () => {
    target.removeEventListener('pointermove', onMove)
    target.removeEventListener('pointerup', stop)
  }
  target.addEventListener('pointermove', onMove)
  target.addEventListener('pointerup', stop)
}

function addDaysKeep(d: Date, n: number) {
  const x = addDays(d, n)
  x.setHours(d.getHours(), d.getMinutes())
  return x
}
