import { describe, expect, it } from 'vitest'
import { shortRangeTitle } from '../src/lib/calendar'
import { clickSlot } from '../src/lib/gridDrag'
import { gridTone } from '../src/lib/gridTone'
import { slotCandidates, slotProblems, type SlotFields } from '../src/lib/slotPicker'
import type { Task } from '../shared/types'

describe('calendar layout helpers', () => {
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
