import { describe, expect, it } from 'vitest'
import { notificationDay, permitsNotification, suggestedNotificationRules as rules } from '../shared/notifications'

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
