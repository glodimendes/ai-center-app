import { describe, expect, it, vi } from 'vitest'
import type { AppState } from '@shared/api'
import type { CalEvent, Preferences } from '@shared/types'
import { clockNow } from '@shared/zones'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Block } from '@shared/types'
import { addDays, isoDate, localISO } from '@shared/time'
import { GoogleCalendar } from '../electron/main/calendar/google'
import { planningDay } from '../electron/main/scheduler/cadence'
import { serve } from '../electron/main/executor/lanes'
import type { GmailAuth } from '../electron/main/mail/gmail-auth'
import { keepToDays, namedDays, sanitizeWish } from '../electron/main/scheduler/wish'
import { VaultService } from '../electron/main/vault/service'
import { createStarterVault } from '../electron/main/vault/starter'
import { newBlocks } from '../src/lib/calendar'
import { eventDrag, eventKey, eventLock } from '../src/lib/eventLock'
import { dragItem, refuseDrag } from '../src/lib/gridDrag'

vi.mock('electron', () => ({ app: { getPath: () => '/nonexistent', isPackaged: false, getAppPath: () => '.' }, BrowserWindow: {}, dialog: {}, nativeTheme: {}, shell: {}, Notification: {}, safeStorage: {} }))

/** Google's calendar API, as far as hand edits use it: one writable and one read-only calendar. */
const remoteGoogle = vi.hoisted(() => {
  const events: { id: string; calendarId: string; summary?: string; start: any; end: any }[] = []
  const api = {
    calendarList: { list: async () => ({ data: { items: [{ id: 'a', summary: 'Home', accessRole: 'owner', selected: true }, { id: 'h', summary: 'Holidays', accessRole: 'reader', selected: true }] } }) },
    events: {
      list: async ({ calendarId }: any) => ({ data: { items: events.filter((e) => e.calendarId === calendarId) } }),
      get: async () => ({ data: {} }),
      insert: async ({ calendarId, requestBody }: any) => (events.push({ ...requestBody, id: 'made', calendarId }), { data: { id: 'made' } }),
      patch: async ({ eventId, requestBody }: any) => void Object.assign(events.find((e) => e.id === eventId)!, requestBody)
    }
  }
  return { events, api }
})
/** The model's answer to a plan request. */
const answer = vi.hoisted(() => ({ wish: {} as unknown }))
vi.mock('../electron/main/context/ask', async (original) => ({ ...(await original<object>()), askJson: async () => answer.wish }))
vi.mock('googleapis', () => ({ google: { auth: { OAuth2: class { setCredentials() {} } }, calendar: () => remoteGoogle.api } }))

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
    context: {}, synced: {}, dismissed: [], viewed: null, calendarGeneration: 0, clock: clockNow(), push: () => {}, unconfirmed: new Map()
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

describe('overlapping edits of one event', () => {
  const at = (c: any) => c.events.map((e: CalEvent) => `${e.id} ${e.start.slice(11, 16)}`).sort()
  const move = (c: any, hour: number) => c.editEvent('a', 'old', { start: `2030-01-01T${hour}:00:00`, end: `2030-01-01T${hour + 1}:00:00` })

  it.each([
    ['both fail', [false, false], '10:00'],
    ['the first fails', [false, true], '16:00'],
    ['the second fails', [true, false], '14:00']
  ])('leave one copy when %s', async (_name, ok, hour) => {
    const { c, writes, holdReads } = await setup()
    // No read comes back to tidy up: the screen has to be right from the edits alone.
    holdReads(new Promise(() => {}))
    const moves = [move(c, 14), move(c, 16)].map((m) => m.catch(() => 'failed'))
    expect(at(c)).toEqual(['old 16:00'])
    for (const [i, good] of ok.entries()) {
      await tick()
      writes[i][good ? 'open' : 'fail']()
      await moves[i]
    }
    expect(at(c)).toEqual([`old ${hour}`])
  })
})

describe('a new event under the hand', () => {
  /** The grid's own gesture handlers, fed by a stand-in for the window. */
  function pointer() {
    const on: Record<string, (e: any) => void> = {}
    const target = { addEventListener: (t: string, fn: (e: any) => void) => void (on[t] = fn), removeEventListener: (t: string) => void delete on[t] }
    const at = (clientX: number, clientY: number) => ({ button: 0, clientX, clientY })
    return { target, down: at(100, 100), drag: (dy: number) => (on.pointermove?.(at(100, 100 + dy)), on.pointerup?.(at(100, 100 + dy))) }
  }
  const gestures = { resize: false, hourPx: 48, snap: 15, colWidth: 120, preview: () => {}, select: () => {} }

  it('is created, drawn draggable, dragged and updated in a writable Google calendar; a read-only one says why', async () => {
    const day = isoDate(addDays(new Date(), 1))
    remoteGoogle.events.length = 0
    remoteGoogle.events.push({ id: 'holiday', calendarId: 'h', summary: 'Holiday', start: { dateTime: `${day}T08:00:00` }, end: { dateTime: `${day}T09:00:00` } })
    const { c } = await setup()
    const google = new GoogleCalendar({ configured: true, connected: true, account: 'x', accessToken: async () => 't' } as unknown as GmailAuth)
    Object.assign(c, { google, events: [], calendar: { provider: 'google', connected: true, configured: true, calendars: await google.calendars() }, pullRemote: async () => false })
    await c.refreshCalendar()
    await c.createEvent({ calendarId: 'a', title: 'Call', start: `${day}T10:00:00`, end: `${day}T11:00:00` })
    const state = () => ({ vault: { preferences: c.vault.preferences }, calendar: c.calendar }) as unknown as AppState
    const drawn = (id: string) => {
      const e: CalEvent = c.events.find((x: CalEvent) => x.id === id)
      return { e, item: { id: eventKey(e), start: e.start, end: e.end, ...eventDrag(state(), e) } }
    }

    const made = drawn('made')
    expect(made.item).toMatchObject({ draggable: true, lock: undefined })
    const hand = pointer()
    let written: Promise<unknown> | undefined
    dragItem(hand.target, hand.down, made.item, { ...gestures, move: (_id, start, end) => (written = c.editEvent(made.e.calendarId, made.e.id, { start, end })) })
    hand.drag(96)
    await written
    expect(remoteGoogle.events.find((e) => e.id === 'made')!.start.dateTime).toContain(`${day}T`)
    expect(drawn('made').e.start).toBe(localISO(new Date(`${day}T12:00:00`)))

    const locked = drawn('holiday')
    expect(locked.item.draggable).toBe(false)
    const said: string[] = []
    const other = pointer()
    refuseDrag(other.target, other.down, locked.item.lock!, (reason) => said.push(reason))
    other.drag(96)
    expect(said).toEqual(['Holidays is read-only.'])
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

describe('days named in a plan request', () => {
  // A Tuesday.
  const now = new Date('2026-12-22T09:00:00')

  it('narrows to the days it names', () => {
    expect(namedDays('plan tomorrow, thesis in the morning', now)).toEqual(['2026-12-23'])
    expect(namedDays('no calls today', now)).toEqual(['2026-12-22'])
    expect(namedDays('only Friday this week', now)).toEqual(['2026-12-25'])
    expect(namedDays('Plan 2027-3-1', now)).toBe('unsupported')
    expect(namedDays('plan 2026-12-24', now)).toEqual(['2026-12-24'])
    expect(namedDays('a light week please', now)).toBeNull()
    expect(namedDays('deep work on Tuesday', now)).toEqual(['2026-12-22'])
    expect(namedDays('next Tuesday: admin', now)).toEqual(['2026-12-29'])
    expect(namedDays('only 24 December', now)).toEqual(['2026-12-24'])
    expect(namedDays('plan 28.12.', now)).toEqual(['2026-12-28'])
    expect(namedDays('tomorrow and Friday', now)).toEqual(['2026-12-23', '2026-12-25'])
    expect(namedDays('24.12. and 28 December', now)).toEqual(['2026-12-24', '2026-12-28'])
    expect(namedDays('Wednesday to Friday', now)).toEqual(['2026-12-23', '2026-12-24', '2026-12-25'])
    expect(namedDays('24–26 December', now)).toEqual(['2026-12-24', '2026-12-25', '2026-12-26'])
    expect(namedDays('move it from Wednesday to Friday', now)).toEqual(['2026-12-23', '2026-12-25'])
  })

  it('tells a longer span from naming no day', () => {
    expect(namedDays('plan my week, light Friday', now)).toBeNull()
    expect(namedDays('at most 1.5 hours of admin, lighter', now)).toEqual([])
  })

  it('refuses dates it cannot plan instead of dropping them', () => {
    for (const text of ['plan 2027-03-01', 'plan 15.1.', 'on 31.02.', 'plan 5 March', 'the week of 5 March', '24 December 2027', 'tomorrow and 20 January']) expect(namedDays(text, now), text).toBe('unsupported')
    for (const text of ['at most 2.5 hours', 'give 1/3 of it to admin', 'finish version 2.3']) expect(namedDays(text, now), text).toEqual([])
  })

  it('keeps only days within the planned dates', () => {
    const prefs = { categories: [] } as unknown as Preferences
    expect(sanitizeWish({ days: ['2026-12-23', '2027-03-01'] }, prefs, now).days).toEqual(['2026-12-23'])
    expect(sanitizeWish({ days: ['2027-03-01'] }, prefs, now).days).toBeUndefined()
  })
})

describe('accepting a request that names days', () => {
  const at = (n: number) => isoDate(addDays(new Date(), n))
  const day = at(2)
  const second = at(3)
  const other = at(4)
  const raw = {
    summary: 'x', days: [day], strategy: 'light',
    limits: [{ date: day, areas: [], maxMinutes: 60 }, { date: other, areas: [], maxMinutes: 0 }],
    hours: [{ date: other, area: 'other', hours: 0 }],
    focus: [{ date: other, from: '09:00', to: '10:00', heading: 'x' }]
  }

  /** A controller over a starter vault with exactly one hour of open work, all of it planned on `other`. */
  async function setup(planning: 'manual' | 'auto', estimate = '1h') {
    const { Controller } = await import('../electron/main/controller')
    const root = mkdtempSync(join(tmpdir(), 'wish-day-'))
    createStarterVault(join(root, 'vault'))
    writeFileSync(join(root, 'vault', 'tasks', 'daily-todos.md'), `## Work\n\n- [ ] Only task ~${estimate}\n`)
    const vault = new VaultService(join(root, 'vault'), () => false, () => {})
    const task = vault.state().tasks[0]
    const block: Block = { id: `${other}:${task.category}:1`, kind: planning === 'manual' ? 'pinned' : 'proposed', ...(planning === 'manual' ? { pinned: true } : {}), category: task.category, title: 'Work', start: `${other}T10:00:00`, end: `${other}T11:00:00`, calendarName: 'Home', chunks: [{ taskId: task.id, minutes: 60 }] }
    if (planning === 'manual') vault.pin({ blockId: block.id, category: block.category, title: block.title, start: block.start, end: block.end, calendar: 'Home', taskIds: [task.id] })
    const c = Object.create(Controller.prototype)
    Object.assign(c, {
      settings: { calendarProvider: 'google', planning }, google: { connected: false }, context: { running: false }, vault, events: [], unconfirmed: new Map(), writeQueue: Promise.resolve(), writing: 0, writes: 0,
      variant: { key: 'balanced' }, lastPlan: { blocks: [block], warnings: [], taskFinish: {} }, synced: {}, dismissed: [], otherProviderBlocks: new Set(), push: () => {},
      lastPrefsHash: JSON.stringify(vault.state().preferences), lastFullDay: planningDay(new Date()), clock: clockNow(), lastCacheText: '', planCacheFile: () => join(root, 'plan.json'), planningDay: () => planningDay(new Date())
    })
    const done = async () => {
      await vault.close()
      rmSync(root, { recursive: true, force: true, maxRetries: 5 })
    }
    const onOther = (p: { blocks: Block[] }) => p.blocks.filter((b) => b.start.startsWith(other) && b.kind !== 'break').map((b) => ({ id: b.id, start: b.start, end: b.end, chunks: b.chunks }))
    return { c, vault, block, done, onOther, expected: [{ id: block.id, start: block.start, end: block.end, chunks: block.chunks }] }
  }

  it('keeps only those days’ changes', () => {
    const prefs = { categories: [{ key: 'other' }] } as unknown as Preferences
    const wish = sanitizeWish(raw, prefs, new Date(), ['x'])
    expect(keepToDays(wish, false)).toMatchObject({ limits: [{ date: day }], hours: [], focus: [], strategy: undefined })
    expect(keepToDays(wish, true).strategy).toBe('light')
  })

  it.each(['manual', 'auto'] as const)('leaves other days’ blocks and tasks alone in %s planning, also with scarce work', async (planning) => {
    const { c, vault, done, onOther, expected } = await setup(planning)
    try {
      answer.wish = raw
      const preview = await c.planWish(`plan ${day}`)
      expect(preview.wish).toMatchObject({ days: [day], limits: [{ date: day }], hours: [], focus: [] })
      expect(onOther(preview.option.plan)).toEqual(expected)

      expect(await c.applyWish(preview.wish, [], preview.option.plan.blocks)).toBeUndefined()
      const weeks = Object.values(vault.state().weeks)
      expect(weeks.flatMap((w) => w.overrides?.dayRules ?? []).flatMap((r) => r.dates ?? [])).toEqual([day])
      expect(weeks.some((w) => w.overrides?.grid)).toBe(false)
      expect(c.forceFull).toBeFalsy()
      expect(c.variant.key).toBe('balanced')
      // Also on the next refreshes, not only the first.
      for (let i = 0; i < 2; i++) expect(onOther(c.computePlan(vault.state()))).toEqual(expected)
      if (planning === 'auto') {
        // A change to the tasks ends it: the plan is refreshed as usual again.
        const v = vault.state()
        c.computePlan({ ...v, tasks: v.tasks.map((t) => ({ ...t, estimateMin: 120 })) })
        expect(c.kept).toBeUndefined()
      }
    } finally {
      await done()
    }
  })

  it.each(['manual', 'auto'] as const)('applies nothing when availability changed after the preview, in %s planning', async (planning) => {
    // More work than the pinned hour, so there is something to place in either mode.
    const { c, vault, done } = await setup(planning, '6h')
    try {
      answer.wish = raw
      const wished = await c.planWish(`plan ${day}`)
      const option = await c.planOption('balanced')
      const before = JSON.stringify(vault.state().weeks)
      // Every planning day fills up.
      c.events = Array.from({ length: 21 }, (_, n) => ({ id: `busy${n}`, calendarId: 'a', calendarName: 'Home', title: 'Busy', start: `${at(n)}T00:00:00`, end: `${at(n)}T23:59:00`, allDay: false }))
      const drawn = option.plan.blocks.filter((b: Block) => b.kind === 'proposed')
      const fresh = await c.applyPlanOption('balanced', undefined, option.plan.blocks, drawn)
      expect(fresh.plan.blocks).not.toEqual(option.plan.blocks)
      expect((await c.applyWish(wished.wish, [], wished.option.plan.blocks)).option).toBeDefined()
      expect(JSON.stringify(vault.state().weeks)).toBe(before)
      expect(c.forceFull).toBeFalsy()
    } finally {
      await done()
    }
  })

  it.each(['manual', 'auto'] as const)('accepts an unchanged preview in %s planning', async (planning) => {
    const { c, done } = await setup(planning, '6h')
    try {
      const option = await c.planOption('balanced')
      // As it arrives from the window.
      expect(await c.applyPlanOption('balanced', undefined, structuredClone(option.plan.blocks), [])).toBeUndefined()
    } finally {
      await done()
    }
  })

  it('writes nothing when a block to add has started while the preview was open', async () => {
    const { c, vault, block, done } = await setup('manual')
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      const add: Block = { ...block, id: 'new', kind: 'proposed', pinned: false, start: `${day}T10:00:00`, end: `${day}T11:00:00` }
      // Nothing replaces the started slot, so what is still ahead matches the reviewed preview.
      const fresh = { option: { plan: { blocks: [] } }, plan: { blocks: [] } }
      c.planOption = async () => fresh
      c.previewWish = () => fresh
      const before = JSON.stringify(vault.state().weeks)
      vi.setSystemTime(new Date(`${day}T10:01:00`))
      expect(await c.applyPlanOption('balanced', undefined, [add], [add])).toBe(fresh)
      expect(await c.applyWish({ ...raw, days: [day] }, [add], [add])).toBe(fresh)
      expect(JSON.stringify(vault.state().weeks)).toBe(before)
      // Still ahead at the click: added.
      vi.setSystemTime(new Date(`${day}T09:59:00`))
      c.previewWish = () => ({ option: { plan: { blocks: [add] } } })
      c.planOption = async () => ({ plan: { blocks: [add] } })
      expect(await c.applyPlanOption('balanced', undefined, [add], [add])).toBeUndefined()
      expect(JSON.stringify(vault.state().weeks)).not.toBe(before)
    } finally {
      vi.useRealTimers()
      await done()
    }
  })

  it('writes no focus time that started while the preview was open', async () => {
    const { c, vault, done } = await setup('manual')
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      vi.setSystemTime(new Date(`${day}T12:00:00`))
      answer.wish = { summary: 'focus', days: [day], focus: [{ date: day, from: '13:00', to: '15:00', heading: 'Work' }] }
      const wished = await c.planWish(`plan ${day}`)
      expect(wished.option.plan.blocks.some((b: Block) => b.start === `${day}T13:00:00` && b.kind === 'pinned')).toBe(true)
      const before = JSON.stringify(vault.state().weeks)
      // The focus slot has begun: its started part is never pinned, so the plan differs and nothing is written.
      vi.setSystemTime(new Date(`${day}T13:20:00`))
      expect((await c.applyWish(wished.wish, [], wished.option.plan.blocks)).option).toBeDefined()
      expect(JSON.stringify(vault.state().weeks)).toBe(before)
      // Under 30 minutes left: no pin replaces it, and the wish's day rule is not written either.
      answer.wish = { summary: 'focus', days: [day], limits: [{ date: day, areas: [], maxMinutes: 60 }], focus: [{ date: day, from: '13:00', to: '14:00', heading: 'Work' }] }
      vi.setSystemTime(new Date(`${day}T12:00:00`))
      const short = await c.planWish(`plan ${day}`)
      vi.setSystemTime(new Date(`${day}T13:40:00`))
      expect((await c.applyWish(short.wish, [], short.option.plan.blocks)).option).toBeDefined()
      expect(JSON.stringify(vault.state().weeks)).toBe(before)
    } finally {
      vi.useRealTimers()
      await done()
    }
  })

  it('writes only additions the fresh plan holds', async () => {
    const { c, vault, done } = await setup('manual', '6h')
    try {
      const { plan } = await c.planOption('balanced')
      const add = newBlocks(plan.blocks, c.currentPlan().blocks, 'next', day, new Date())
      expect(add.length).toBeGreaterThan(0)
      answer.wish = raw
      const wished = await c.planWish(`plan ${day}`)
      const before = JSON.stringify(vault.state().weeks)
      // The reviewed plan matches, the block to add does not; nor may one be added twice.
      const moved = { ...add[0], start: `${day}T03:00:00`, end: `${day}T04:00:00` }
      for (const other of [[moved], [add[0], add[0]]]) expect((await c.applyPlanOption('balanced', undefined, plan.blocks, other)).plan.blocks).toEqual(plan.blocks)
      expect((await c.applyWish(wished.wish, [moved], wished.option.plan.blocks)).option).toBeDefined()
      expect(JSON.stringify(vault.state().weeks)).toBe(before)
      expect(await c.applyPlanOption('balanced', undefined, plan.blocks, add)).toBeUndefined()
      expect(JSON.stringify(vault.state().weeks)).not.toBe(before)
    } finally {
      await done()
    }
  })

  it('follows the conversation’s days', async () => {
    const { c, done } = await setup('manual')
    try {
      const limit = (date: string) => ({ date, areas: [], maxMinutes: 60 })
      const said: string[] = []
      let wish: unknown
      const say = async (text: string, ...dates: string[]) => {
        answer.wish = { summary: 'x', limits: dates.map(limit), hours: [], focus: [] }
        const r = await c.planWish(text, { said: [...said], wish })
        said.push(text)
        wish = r.wish
        return { days: r.wish.days, limited: r.wish.limits.map((l: { date: string }) => l.date) }
      }
      expect(await say(`plan ${day}`, day, other)).toEqual({ days: [day], limited: [day] })
      expect(await say(`plan ${day} and ${second}`, day, second, other)).toEqual({ days: [day, second], limited: [day, second] })
      expect(await say('a bit lighter', day, second, other)).toEqual({ days: [day, second], limited: [day, second] })
      // Naming a day replaces the scope, even when the model echoes the earlier ones.
      expect(await say(`only ${second} instead`, day, second, other)).toEqual({ days: [second], limited: [second] })
      expect(await say('a bit lighter', day, second, other)).toEqual({ days: [second], limited: [second] })
      await expect(say(`${at(20)} instead`, day)).rejects.toThrow('next 14 days')
      await expect(c.applyWish({ ...(wish as object), days: [at(-1)] }, [], [])).rejects.toThrow('next 14 days')
    } finally {
      await done()
    }
  })
})
