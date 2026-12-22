import { expect, it } from 'vitest'
import type { AppState } from '@shared/api'
import { homeEvents, homeFocus, homeReviewCount } from '../src/lib/homeReview'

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
