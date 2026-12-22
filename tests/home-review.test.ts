import { expect, it } from 'vitest'
import type { AppState } from '@shared/api'
import type { HarnessState, LinkedRun, RunsView } from '@shared/harness'
import { homeEvents, homeFocus, homeReviewCount, homeRuns } from '../src/lib/homeReview'

const now = new Date(2026, 11, 21, 10)
const at = (hour: number) => `2026-12-21T${hour}:00:00`
const events = [10, 12, 14].map((hour) => ({ id: String(hour), start: at(hour), end: at(hour + 1), calendarName: 'Work' }))
const state = {
  home: [{ kind: 'now' }], plan: { blocks: [] }, settings: {}, events,
  vault: { tasks: [
    { id: '1', title: 'First', due: '2026-12-21' },
    { id: '2', title: 'New', due: '2026-12-21' },
    { id: '3', title: 'Other', due: '2026-12-21' }
  ], preferences: { staleOverdueDays: 7, ignoreCalendars: [] } },
  newTaskIds: ['2'],
  agents: [{ wrapUp: {} }],
  feed: { proposals: [{}], results: [{ tasks: ['Follow up', 'Follow up'] }] }
} as unknown as AppState

it('keeps priority sub-bullets and excludes focus and inbox tasks from Due', () => {
  const focus = homeFocus(state, now, '- First\n  - Detail\n- Second\n- Third\n- Fourth')
  expect(focus.priorities).toEqual(['- First\n  - Detail', '- Second', '- Third'])
  expect(focus.due.map((task) => task.id)).toEqual(['3'])
})

it('excludes the current and next events from Coming up', () => {
  const { upcoming } = homeEvents(state, now, {
    current: { eventId: '10', start: at(10) }, next: { eventId: '12', start: at(12) }
  })
  expect(upcoming.map((event) => event.id)).toEqual(['14'])
})

it('counts only distinct follow-ups per result and includes all proposal sources', () => {
  expect(homeReviewCount(state, 1, 2, 3)).toBe(9)
})

const link = (threadId: string, state: HarnessState, taskId = '1'): LinkedRun => ({
  taskId, threadId, missing: false,
  run: { threadId, projectId: 'p', title: `Run ${threadId}`, state, providerState: state === 'unknown' ? 'paused' : state, updatedAt: at(9) }
})
const view = (over: Partial<RunsView> = {}): RunsView => ({
  projectId: 'p', connection: 'ok', asOf: now.toISOString(), stale: false, runs: [],
  links: [link('a', 'waiting_for_you'), link('a', 'waiting_for_you', '3'), link('b', 'running'), link('c', 'unknown', 'gone'), { taskId: '1', threadId: 'd', missing: true }],
  ...over
})
const withRuns = (runs: RunsView | null) => ({ ...state, runs }) as AppState

it('shows linked run states and sends only waiting threads to review, once each', () => {
  const runs = homeRuns(withRuns(view()), now)!
  expect(runs.rows.map((row) => [row.task, row.state])).toEqual([
    ['First', 'Waiting for you'], ['Other', 'Waiting for you'], ['First', 'Running'],
    ['Linked task not found', 'Unknown (paused)'], ['First', 'Not in the list']
  ])
  expect(runs.waiting.map((row) => row.run)).toEqual(['Run a'])
  expect(runs.stale).toBe(false)
  expect(homeReviewCount(withRuns(view()), 1, 2, 3)).toBe(10)
})

it('marks old or unreadable data stale', () => {
  expect(homeRuns(withRuns(view()), new Date(now.getTime() + 91_000))!.stale).toBe(true)
  const limited = homeRuns(withRuns(view({ connection: 'limited', reason: 'unavailable', stale: true })), now)!
  expect(limited).toMatchObject({ stale: true, asOf: now.toISOString(), problem: "Agent runs can't be read: not reachable." })
})

it('hides the section and counts nothing when disconnected or unlinked', () => {
  for (const runs of [null, view({ connection: 'absent' }), view({ connection: 'loading' }), view({ links: [] })]) {
    expect(homeRuns(withRuns(runs), now)).toBeNull()
    expect(homeReviewCount(withRuns(runs), 1, 2, 3)).toBe(9)
  }
})
