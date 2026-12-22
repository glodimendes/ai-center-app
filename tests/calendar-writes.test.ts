import { describe, expect, it, vi } from 'vitest'
import type { AppState } from '@shared/api'
import type { CalEvent, Preferences } from '@shared/types'
import { clockNow } from '@shared/zones'
import { serve } from '../electron/main/executor/lanes'
import { namedDay, sanitizeWish } from '../electron/main/scheduler/wish'
import { eventLock } from '../src/lib/eventLock'

vi.mock('electron', () => ({ app: { getPath: () => '/nonexistent', isPackaged: false, getAppPath: () => '.' }, BrowserWindow: {}, dialog: {}, nativeTheme: {}, shell: {}, Notification: {}, safeStorage: {} }))

function gate() {
  let open!: () => void
  const wait = new Promise<void>((resolve) => (open = resolve))
  return { wait, open }
}
const tick = () => new Promise((resolve) => setTimeout(resolve, 0))

describe('executor lanes', () => {
  it('reads wait for nothing, writes go one at a time, and a sign-in holds up neither', async () => {
    const snapshot = gate()
    const signIn = gate()
    const first = gate()
    const log: string[] = []
    const replies: number[] = []
    const answer = serve({
      mailSnapshot: () => snapshot.wait,
      connect: () => signIn.wait,
      userInsert: () => first.wait,
      userRemove: () => log.push('remove'),
      events: () => log.push('events'),
      disconnect: () => log.push('disconnect')
    }, (reply) => replies.push(reply.id))
    const send = (id: number, method: string) => answer({ id, method, args: [] })
    void send(1, 'mailSnapshot')
    void send(2, 'connect')
    void send(3, 'userInsert')
    void send(4, 'userRemove')
    void send(5, 'events')
    await tick()
    expect(log).toEqual(['events'])
    first.open()
    await tick()
    expect(log).toEqual(['events', 'remove'])
    // Signing out waits for the sign-in under way.
    void send(6, 'disconnect')
    await tick()
    expect(log).not.toContain('disconnect')
    signIn.open()
    await tick()
    expect(log).toContain('disconnect')
    expect(replies).not.toContain(1)
    snapshot.open()
  })

  it('answers an unknown method with an error', async () => {
    const replies: { id: number; error?: string }[] = []
    await serve({}, (reply) => replies.push(reply))({ id: 7, method: 'toString', args: [] })
    expect(replies).toEqual([{ id: 7, error: expect.stringContaining('doesn’t know') }])
  })
})

const calendars = [{ id: 'a', name: 'Home', writable: true, color: '#000' }]
const event = (id: string, hour = 10): CalEvent => ({ id, calendarId: 'a', calendarName: 'Home', title: id, start: `2030-01-01T${hour}:00:00`, end: `2030-01-01T${hour + 1}:00:00`, allDay: false })

/** The controller's calendar half over a calendar whose writes and reads are released by hand. */
async function setup() {
  const { Controller } = await import('../electron/main/controller')
  let remote = [event('old')]
  const writes: { open: () => void; fail: () => void }[] = []
  const write = <T>(apply: () => T) => new Promise<T>((resolve, reject) => writes.push({ open: () => resolve(apply()), fail: () => reject(new Error('Google said no')) }))
  let hold: Promise<void> | undefined
  const google = {
    kind: 'google', connected: true, configured: true,
    calendars: async () => calendars,
    events: async () => {
      const seen = [...remote]
      await hold
      return seen
    },
    userInsert: () => write(() => (remote.push(event('new', 12)), 'new')),
    userUpdate: (_c: string, id: string) => write(() => id),
    userRemove: (_c: string, id: string) => write(() => void (remote = remote.filter((e) => e.id !== id)))
  }
  const c = Object.create(Controller.prototype)
  Object.assign(c, {
    settings: { calendarProvider: 'google' }, google, events: [...remote], calendar: { provider: 'google', connected: true, configured: true, calendars },
    vault: { preferences: { protectedCalendars: [], horizonDays: 14 } }, writeQueue: Promise.resolve(), writing: 0, writes: 0, refreshSeq: 0, appliedFull: 0,
    context: {}, synced: {}, dismissed: [], viewed: null, calendarGeneration: 0, clock: clockNow(), push: () => {}
  })
  return { c, writes, ids: () => c.events.map((e: CalEvent) => e.id).sort(), holdReads: (p: Promise<void> | undefined) => (hold = p) }
}

describe('hand edits show at once', () => {
  it('removes a deleted event before the write ends, and a read that overlaps cannot bring it back', async () => {
    const { c, writes, ids, holdReads } = await setup()
    const read = gate()
    holdReads(read.wait)
    const refresh = c.refreshCalendar()
    const done = c.deleteEvent('a', 'old')
    expect(ids()).toEqual([])
    await tick()
    holdReads(undefined)
    read.open()
    await tick()
    expect(ids()).toEqual([])
    writes[0].open()
    await Promise.all([done, refresh])
    expect(ids()).toEqual([])
  })

  it('shows a new event from the write’s result and a move at once; a failed write puts it back', async () => {
    const { c, writes, ids, holdReads } = await setup()
    holdReads(new Promise(() => {}))
    const created = c.createEvent({ calendarId: 'a', title: 'new', start: '2030-01-01T12:00:00', end: '2030-01-01T13:00:00' })
    await tick()
    writes[0].open()
    await created
    expect(ids()).toEqual(['new', 'old'])
    const moved = c.editEvent('a', 'old', { start: '2030-01-01T15:00:00', end: '2030-01-01T16:00:00' })
    expect(c.events.find((e: CalEvent) => e.id === 'old').start).toBe('2030-01-01T15:00:00')
    await tick()
    writes[1].fail()
    await expect(moved).rejects.toThrow('Google said no')
    expect(c.events.find((e: CalEvent) => e.id === 'old').start).toBe('2030-01-01T10:00:00')
  })
})

describe('event lock', () => {
  it('leaves an event the user just made draggable and names the reason otherwise', () => {
    const state = (protectedCalendars: string[], writable: boolean) => ({ vault: { preferences: { protectedCalendars } }, calendar: { calendars: [{ id: 'a', writable }] } }) as unknown as AppState
    expect(eventLock(state(['Birthdays'], true), event('new'))).toBeNull()
    expect(eventLock(state([], false), event('new'))).toContain('read-only')
    expect(eventLock(state(['ho'], true), event('new'))).toContain('protected')
  })
})

describe('a day named in a plan request', () => {
  // A Tuesday.
  const now = new Date('2026-12-22T09:00:00')

  it('narrows to the one day it names', () => {
    expect(namedDay('plan tomorrow, thesis in the morning', now)).toBe('2026-12-23')
    expect(namedDay('no calls today', now)).toBe('2026-12-22')
    expect(namedDay('keep Friday light', now)).toBe('2026-12-25')
    expect(namedDay('deep work on Tuesday', now)).toBe('2026-12-22')
    expect(namedDay('next Tuesday: admin', now)).toBe('2026-12-29')
    expect(namedDay('only 24 December', now)).toBe('2026-12-24')
    expect(namedDay('plan 28.12.', now)).toBe('2026-12-28')
  })

  it('keeps the chosen scope when it names a longer span, several days or none', () => {
    expect(namedDay('plan my week, light Friday', now)).toBeNull()
    expect(namedDay('tomorrow and Friday', now)).toBeUndefined()
    expect(namedDay('at most 1.5 hours of admin, lighter', now)).toBeUndefined()
  })

  it('keeps only a day within the planned dates', () => {
    const prefs = { categories: [] } as unknown as Preferences
    expect(sanitizeWish({ day: '2026-12-23' }, prefs, now).day).toBe('2026-12-23')
    expect(sanitizeWish({ day: '2027-03-01' }, prefs, now).day).toBeUndefined()
  })
})
