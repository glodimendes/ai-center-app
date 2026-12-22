import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ProactiveNotifications } from '../electron/main/notifications'
import { describe, expect, it, vi } from 'vitest'
import { notificationDay, permitsNotification, suggestedNotificationRules as rules } from '../shared/notifications'

const show = vi.hoisted(() => vi.fn())
vi.mock('electron', () => ({
  Notification: class {
    static isSupported = () => true
    once() {}
    show = show
  }
}))

const at = (time: string) => new Date(`2026-12-22T${time}:00Z`)
const permits = (time: string, zone = 'UTC') => permitsNotification(rules, 'deadlines', 0, at(time), zone)

describe('proactive notification rules', () => {
  it('requires explicit setup and respects pause and categories', () => {
    const noon = at('12:00')
    expect(permitsNotification(undefined, 'replies', 0, noon, 'UTC')).toBe(false)
    expect(permitsNotification({ ...rules, paused: true }, 'replies', 0, noon, 'UTC')).toBe(false)
    expect(permitsNotification(rules, 'projects', 0, noon, 'UTC')).toBe(false)
    expect(permitsNotification(rules, 'replies', 0, noon, 'UTC')).toBe(true)
    expect(permitsNotification(rules, 'deadlines', 0, noon, 'UTC')).toBe(true)
  })

  it('stops at the daily cap', () => {
    expect(permitsNotification(rules, 'replies', 4, at('12:00'), 'UTC')).toBe(true)
    expect(permitsNotification(rules, 'deadlines', 5, at('12:00'), 'UTC')).toBe(false)
  })

  it('honors quiet hours across midnight with inclusive start and exclusive end', () => {
    expect(permits('20:59')).toBe(true)
    expect(permits('21:00')).toBe(false)
    expect(permits('00:00')).toBe(false)
    expect(permits('07:59')).toBe(false)
    expect(permits('08:00')).toBe(true)
  })

  it('uses the selected wall clock for quiet hours and day', () => {
    expect(permits('09:00', 'Europe/Zurich')).toBe(true)
    expect(permits('09:00', 'America/Sao_Paulo')).toBe(false)
    expect(notificationDay(at('01:00'), 'America/Sao_Paulo')).toBe('2026-12-21')
    const daytime = { ...rules, quietStart: '12:00', quietEnd: '14:00' }
    expect(permitsNotification(daytime, 'replies', 0, at('12:30'), 'UTC')).toBe(false)
    expect(permitsNotification(daytime, 'replies', 0, at('14:00'), 'UTC')).toBe(true)
  })
})

it('skips disk pruning when inactive and remembers the deadline day after restart', () => {
  const dir = mkdtempSync(join(tmpdir(), 'notification-counts-'))
  try {
    const file = join(dir, 'counts.json')
    const stale = '{"2025-01-01":{"shown":1}}'
    writeFileSync(file, stale)
    const enabled = { ...rules, quietStart: '00:00', quietEnd: '00:00' }
    const notice = () => new ProactiveNotifications(file, () => enabled, () => {})
    expect(notice().check('deadlines', at('12:00'))).toBe(false)
    expect(readFileSync(file, 'utf8')).toBe(stale)
    writeFileSync(file, 'broken-json')
    expect(notice().check('deadlines', at('12:00'), 'task')).toBe(true)
    expect(notice().check('deadlines', at('12:00'), 'task')).toBe(false)
    expect(show).toHaveBeenCalledOnce()
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
