import { describe, expect, it } from 'vitest'
import { compactRange, previewKey, shortRangeTitle } from '../src/lib/calendar'
import { clickSlot, drawItem } from '../src/lib/gridDrag'
import { gridTone } from '../src/lib/gridTone'
import { blockDestination, slotCandidates, slotProblems, type SlotFields } from '../src/lib/slotPicker'
import type { CalendarInfo, Task } from '../shared/types'

describe('calendar layout helpers', () => {
  it('redraws a preview when the same slot gets other tasks', () => {
    const slot = (taskId: string) => ({ days: ['2026-12-22'], leaving: {}, blocks: [{ id: 'x', kind: 'proposed' as const, category: 'work', title: 'Work', calendarName: 'Home', start: '2026-12-22T10:00:00', end: '2026-12-22T11:00:00', chunks: [{ taskId, minutes: 60 }] }] })
    expect(previewKey(slot('a'))).toBe(previewKey(slot('a')))
    expect(previewKey(slot('b'))).not.toBe(previewKey(slot('a')))
  })

  it('keeps the narrow title to the days shown', () => {
    expect(shortRangeTitle('day', '2026-12-22', 'en-GB')).toBe('22 Dec')
    // Intl pads the dash with narrow spaces in places.
    const week = (date: string, locale: string) => shortRangeTitle('week', date, locale).replace(/\s/g, '')
    expect(week('2026-12-22', 'en-GB')).toBe('21–27Dec')
    expect(week('2026-12-22', 'en-US')).toBe('Dec21–27')
    expect(week('2026-12-30', 'en-GB')).toBe('28Dec–3Jan')
    expect(shortRangeTitle('month', '2026-12-22', 'en-GB')).toBe('Dec 2026')
  })

  it('turns a click into an hour from the half hour, inside the day', () => {
    expect(clickSlot(10 * 60 + 25)).toEqual({ from: 600, to: 660 })
    expect(clickSlot(10 * 60 + 30)).toEqual({ from: 630, to: 690 })
    expect(clickSlot(23 * 60 + 50)).toEqual({ from: 1380, to: 1425 })
  })

  it('tells a click from a draw by how far the pointer travelled, not by the snapped ends', () => {
    const press = (moves: number[]) => {
      const on: Record<string, (e: { button: number; clientX: number; clientY: number }) => void> = {}
      const at = (clientY: number) => ({ button: 0, clientX: 50, clientY })
      const said: string[] = []
      // One pixel per minute from 0:00, snapped to quarters: 10:07 and 10:08 are either side of a boundary.
      drawItem({ addEventListener: (type, fn) => (on[type] = fn), removeEventListener: (type) => delete on[type] }, at(607), {
        snap: 15,
        minuteAt: (y) => Math.round(y / 15) * 15,
        preview: (d) => d && said.push('preview'),
        draw: (from, to) => said.push(`draw ${from}-${to}`),
        click: () => said.push('click')
      })
      for (const y of moves) on.pointermove(at(y))
      on.pointerup(at(moves.at(-1) ?? 607))
      return said
    }
    expect(press([608])).toEqual(['click'])
    expect(press([630])).toEqual(['preview', 'draw 600-630'])
    // A drag that ends where it began is neither.
    expect(press([630, 607])).toEqual(['preview', 'preview'])
  })

  it('writes a range compactly', () => {
    expect(compactRange(9 * 60, 10 * 60 + 45)).toBe('9–10:45')
    expect(compactRange(10 * 60 + 5, 11 * 60)).toBe('10:05–11')
  })

  it('paints proposals, events, open time and work apart', () => {
    expect(gridTone({ id: 'ghost:chat:1', calendarEvent: false })).toBe('proposal')
    expect(gridTone({ id: 'cal:ev', calendarEvent: true })).toBe('event')
    expect(gridTone({ id: 'hold:a|b' })).toBe('open')
    expect(gridTone({ id: 'pin:1' })).toBe('work')
  })
})

const task = (id: string, extra: Partial<Task> = {}) => ({ id, title: id, section: [], category: 'study', priority: 'medium', done: false, childIds: [], ...extra }) as unknown as Task

describe('slot picker', () => {
  const tasks = [task('long', { estimateMin: 180, due: '2026-12-23' }), task('later'), task('soon', { estimateMin: 30, due: '2026-12-24' }), task('done', { done: true }), task('parent', { childIds: ['later'] }), task('other', { category: 'home', priority: 'high' })]
  const ids = (o: Partial<Parameters<typeof slotCandidates>[1]>) => slotCandidates(tasks, { query: '', minutes: 60, taken: [], ...o }).map((t) => t.id)

  it('offers open leaf tasks, those that fit the slot first, by deadline and priority', () => {
    expect(ids({})).toEqual(['soon', 'other', 'later', 'long'])
  })

  it('narrows by search and area and leaves out what is already chosen', () => {
    expect(ids({ query: ' LAT ' })).toEqual(['later'])
    expect(ids({ area: 'home' })).toEqual(['other'])
    expect(ids({ taken: ['soon'] })).not.toContain('soon')
  })

  it('says what is missing before saving', () => {
    const ok: SlotFields = { kind: 'block', day: '2026-12-22', lastDay: '2026-12-22', allDay: false, from: '10:00', to: '11:00', title: '', calendarId: '', overnight: false }
    expect(slotProblems(ok)).toEqual([])
    expect(slotProblems({ ...ok, kind: 'event' })).toEqual(['Add a title', 'Choose a calendar'])
    expect(slotProblems({ ...ok, to: '09:00' })).toEqual(['End must be after start'])
    expect(slotProblems({ ...ok, kind: 'log', to: '00:30', from: '23:00', overnight: true })).toEqual([])
    expect(slotProblems({ ...ok, day: '', from: '' })).toEqual(['Choose a date', 'Set start and end'])
  })
})

describe('time block destination', () => {
  const cal = (name: string, writable = true) => ({ id: name, name, writable }) as unknown as CalendarInfo
  const to = (name: string, o: Partial<Parameters<typeof blockDestination>[0]> = {}) =>
    blockDestination({ name, calendars: [cal('Study'), cal('Shared', false), cal('Birthdays')], protectedNames: ['birth'], connected: true, manual: true, ...o })

  it('promises a write only to a calendar Sync accepts', () => {
    expect(to('Study')).toEqual({ text: 'Goes to your Study calendar now, as a time block. You can move it later.' })
    expect(to('Study', { manual: false }).text).toContain('at the next Sync')
    for (const [name, why] of [['Work', 'was not found'], ['Shared', 'is read-only'], ['Birthdays', 'is protected']]) {
      const d = to(name)
      expect(d.localOnly).toBe(true)
      expect(d.text).toContain(`Kept in the app only: your ${name} calendar ${why}.`)
    }
    expect(to('Work', { connected: false }).text).toBe('Kept in the app until a calendar is connected.')
  })
})
