import { describe, expect, it } from 'vitest'
import type { Task } from '@shared/types'
import { isAppOnlyLog, recordLog } from '@shared/record'
import { blockOps } from '../electron/main/calendar/sync'
import { DEFAULT_PREFERENCES } from '../electron/main/vault/preferences'
import { sanitizeWrap } from '../electron/main/context/wrapup'

const record = { start: '2026-12-01T23:30:00', end: '2026-12-02T00:15:00', category: 'work', title: 'Report', taskIds: [] }

describe('recorded time', () => {
  it('counts the minutes across midnight and files the entry under its first day', () => {
    const { entry, pin } = recordLog('log:a', record)
    expect(entry).toMatchObject({ date: '2026-12-01', actualMin: 45, status: 'done' })
    expect(pin.end).toBe(record.end)
  })

  it('refuses less than a minute and more than a day', () => {
    expect(() => recordLog('log:a', { ...record, end: record.start })).toThrow()
    expect(() => recordLog('log:a', { ...record, end: '2026-12-03T00:15:00' })).toThrow()
  })

  it('is never written to a calendar', () => {
    expect(isAppOnlyLog('log:timer:1')).toBe(true)
    expect(isAppOnlyLog('pin:1')).toBe(false)
    const block = { id: 'log:a', kind: 'pinned' as const, category: 'work', title: 'Report', start: record.start, end: record.end, calendarName: 'Planner', chunks: [] }
    const calendars = [{ id: 'c', name: 'Planner', writable: true }] as Parameters<typeof blockOps>[3]
    expect(blockOps('log:a', block, undefined, calendars, DEFAULT_PREFERENCES, []).ops).toEqual([])
    expect(blockOps('pin:a', { ...block, id: 'pin:a' }, undefined, calendars, DEFAULT_PREFERENCES, []).ops).toHaveLength(1)
  })
})

describe('wrap-up entries', () => {
  const now = new Date('2026-12-01T18:00:00')
  const tasks = [{ id: 't1', title: 'Write report', category: 'work', section: ['Work'] } as unknown as Task]
  const logged = [{ title: 'Standup', start: '2026-12-01T09:00:00', end: '2026-12-01T09:30:00' }]
  const run = (entries: unknown[]) => sanitizeWrap({ entries }, DEFAULT_PREFERENCES, now, logged, tasks)

  it('keeps a known task and clips an entry at the current time', () => {
    const { entries } = run([{ from: '17:30', minutes: 120, title: 'Report', task: 1, finished: true }])
    expect(entries[0]).toMatchObject({ taskIds: ['t1'], category: 'work', finished: true, end: '2026-12-01T18:00:00' })
  })

  it('drops overlaps, times to come and unusable times, and ignores unknown tasks', () => {
    const { entries, dropped } = run([
      { from: '09:15', minutes: 30, title: 'Overlaps' },
      { from: '19:00', minutes: 30, title: 'Later' },
      { from: '9', minutes: 30, title: 'No time' },
      { from: '10:00', minutes: 60, title: 'Email', task: 7, area: 'nowhere', finished: true },
      { from: '10:30', minutes: 30, title: 'Twice' }
    ])
    expect(entries).toHaveLength(1)
    expect(entries[0]).toMatchObject({ title: 'Email', taskIds: [], finished: false })
    expect(dropped).toHaveLength(4)
  })
})
