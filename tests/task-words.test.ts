import { expect, it } from 'vitest'
import type { Task } from '@shared/types'
import { proseInWords, readableDates, shortDay, taskInWords } from '@shared/tokens'
import { alertSummary, rowMeta } from '../src/lib/taskMeta'

const today = new Date(2026, 11, 22, 10)
const task = (extra: Partial<Task>) => ({ title: 'x', done: false, ...extra }) as Task

it('shows a task line as title and words, and leaves a plain line as written', () => {
  expect(taskInWords('Send the form !high due:2026-12-21 ~2h repeat:weekly', today)).toBe('Send the form · Due Dec 21 · ~2h · High priority · Every week')
  expect(taskInWords('Call back by 05.01', today)).toBe('Call back · Due Jan 5, 2027')
  expect(taskInWords('Plain  line, kept', today)).toBe('Plain  line, kept')
})

it('replaces tokens quoted in prose and leaves ordinary words', () => {
  expect(proseInWords('Added (due:2026-12-21) !urgent @spread, by 5/6 votes, ~2h.', today)).toBe('Added (Due Dec 21) Urgent Spread until due, by 5/6 votes, ~2h.')
  expect(proseInWords('see https://example.com/due:2026-12-21 and hi!low', today)).toBe('see https://example.com/due:2026-12-21 and hi!low')
})

it('formats short days and the planner messages', () => {
  expect(['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-25', '2026-12-11'].map((d) => shortDay(d, today))).toEqual(['Yesterday', 'Today', 'Tomorrow', 'Fri', 'Dec 11'])
  expect(readableDates('Overdue since 2026-12-11. Clashes at 12-23 14:00', today)).toBe('Overdue since Dec 11. Clashes at Tomorrow 14:00')
})

it('picks one date or estimate for a list row', () => {
  expect(rowMeta(task({ due: '2026-12-18', estimateMin: 60 }), today)).toEqual({ text: 'Overdue · Dec 18', tone: 'danger' })
  expect(rowMeta(task({ estimateMin: 90 }), today)).toEqual({ text: '~1h30m' })
  expect(rowMeta(task({ estimateMin: 90 }), today, { plannedStart: '2026-12-22T14:00:00' })).toEqual({ text: 'Today 14:00' })
  expect(rowMeta(task({ done: true, due: '2026-12-18' }), today)).toBeUndefined()
})

it('names the alert categories', () => {
  expect(alertSummary(['stale', 'overdue', 'overdue'])).toBe('2 overdue · 1 stale')
})
