import { expect, it } from 'vitest'
import type { Task } from '@shared/types'
import { proseInWords, readableDates, shortDay, taskInWords } from '@shared/tokens'
import { alertSummary, followSelection, rowMeta, selection } from '../src/lib/taskMeta'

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

it('reads habits as words in prose and in a task line', () => {
  expect(proseInWords('Run 3x/week, swim (2x/w). Keep 3x/weekly and a3x/week', today)).toBe('Run 3× a week, swim (2× a week). Keep 3x/weekly and a3x/week')
  expect(taskInWords('Run 3x/week ~1h', today)).toBe('Run · ~1h · 3× a week')
})

it('follows a rename made in the pane and drops a selection whose task is gone', () => {
  const at = (id: string, line: number, title: string) => task({ id, line, title, file: 'todo.md' })
  const renamed = { id: 'a#0', file: 'todo.md', line: 1, title: 'b' }
  expect(followSelection([at('b#0', 1, 'b')], 'a#0', renamed)?.id).toBe('b#0')
  // the second "a" takes over the first one's id
  expect(followSelection([at('b#0', 1, 'b'), at('a#0', 2, 'a')], 'a#0', renamed)?.id).toBe('b#0')
  // before the write comes back
  expect(followSelection([at('a#0', 1, 'a')], 'a#0', renamed)?.id).toBe('a#0')
  // removed elsewhere while another task moved onto its line
  expect(followSelection([at('c#0', 1, 'c')], 'a#0', null)).toBeUndefined()
})

it('forgets a finished rename when a task is selected anew', () => {
  const at = (id: string, line: number, title: string) => task({ id, line, title, file: 'todo.md' })
  // two "a"s; the first became "b" and the second took over its id
  const tasks = [at('b#0', 1, 'b'), at('a#0', 2, 'a')]
  let was = { taskId: 'a#0' as string | null, renamed: { id: 'a#0', file: 'todo.md', line: 1, title: 'b' } as Parameters<typeof followSelection>[2] }
  // the pane follows the rename, then the remaining "a" is clicked
  was = selection(followSelection(tasks, was.taskId, was.renamed)!.id, was)
  was = selection('a#0', was)
  expect(followSelection(tasks, was.taskId, was.renamed)?.id).toBe('a#0')
  // clicking the task whose rename is still being written keeps following it
  const pending = { taskId: 'a#0', renamed: { id: 'a#0', file: 'todo.md', line: 1, title: 'b' } }
  expect(selection('a#0', pending)).toEqual(pending)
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
