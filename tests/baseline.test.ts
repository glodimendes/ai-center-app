import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { AgentHub, RUN_TIMEOUT_MS } from '../electron/main/agents/hub'
import { parseWeekly, serializeWeekly } from '../electron/main/vault/weekly'
import { summarizeBaseline, withRating } from '../shared/ratings'
import { GRACE_MS, lockHeld, parseTimes, tick } from '../shared/schedule'
import { DEFAULT_PREFERENCES } from '../electron/main/vault/preferences'

const at = (h: number, m = 0) => new Date(2026, 11, 17, h, m, 0).getTime()
const sched = { times: ['08:00', '17:30'], paused: false }

describe('schedule', () => {
  it('parses times', () => expect(parseTimes('8:00, 17:30 25:00 x 08:00')).toEqual(['08:00', '17:30']))
  it('a slot reached since the last tick is due once', () => {
    expect(tick(sched, at(7, 59), at(8, 0)).due?.getHours()).toBe(8)
    expect(tick(sched, at(8, 0), at(8, 1)).due).toBeNull()
  })
  it('a slot missed while the app was closed is skipped and named, never caught up', () => {
    const t = tick(sched, at(7, 0), at(9, 0))
    expect(t.due).toBeNull()
    expect(t.missed?.getHours()).toBe(8)
    expect(now(at(8, 0) + GRACE_MS + 1)).toBe(true)
  })
  it('paused: nothing runs, the skip is reported', () => {
    const t = tick({ ...sched, paused: true }, at(7, 59), at(8, 0))
    expect(t.due).toBeNull()
    expect(t.pausedSkip?.getHours()).toBe(8)
  })
  it('a lock is held by a live process and goes stale', () => {
    const lock = { pid: 1, startedAt: 1000 }
    expect(lockHeld(lock, 2000, 5000, () => true)).toBe(true)
    expect(lockHeld(lock, 2000, 5000, () => false)).toBe(false)
    expect(lockHeld(lock, 9000, 5000, () => true)).toBe(false)
    expect(lockHeld(null, 1, 5, () => true)).toBe(false)
  })
})
const now = (n: number) => tick(sched, at(7, 0), n).due === null

describe('missed while closed', () => {
  it('a slot that predates the process start is missed even inside the grace window', () => {
    const t = tick(sched, at(7, 59), at(8, 1), at(8, 1))
    expect(t.due).toBeNull()
    expect(t.missed?.getHours()).toBe(8)
    expect(tick(sched, at(8, 1), at(17, 30), at(8, 1)).due?.getHours()).toBe(17)
  })
})

describe('single flight in the hub', () => {
  const dirs: string[] = []
  afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true, force: true })))
  const hub = (dir: string) => new AgentHub({ dataDir: dir, binary: 'x', script: 'y', feed: async () => 'ok', mailSource: () => ({ list: () => [], get: () => { throw new Error('none') } }), changed: () => {}, signedIn: () => true, claudeBinary: async () => { throw new Error('stop') } })
  it('two hubs starting at once: exactly one gets the lock, and a run only removes its own lock', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'lock-'))
    dirs.push(dir)
    const a = hub(dir)
    const b = hub(dir)
    const results = [a, b].map((h) => { try { h.start('mail-triage'); return 'ok' } catch (e) { return (e as Error).message } })
    expect(results.filter((r) => r === 'ok')).toHaveLength(1)
    expect(results.find((r) => r !== 'ok')).toContain('already running')
    // Wait for the failed run to release; then a successor's lock (another owner) must survive a late drop.
    const file = join(dir, 'agent-locks', 'mail-triage.json')
    for (let i = 0; i < 50 && existsSync(file); i++) await new Promise((r) => setTimeout(r, 20))
    writeFileSync(file, JSON.stringify({ pid: process.pid, startedAt: Date.now(), owner: 'successor' }))
    ;(a as any).dropLock('mail-triage')
    ;(b as any).dropLock('mail-triage')
    expect(existsSync(file)).toBe(true)
  })

  it('a stale lock is replaced by one starter only', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'lock-'))
    dirs.push(dir)
    mkdirSync(join(dir, 'agent-locks'))
    writeFileSync(join(dir, 'agent-locks', 'mail-triage.json'), JSON.stringify({ pid: 2 ** 22 + 1, startedAt: Date.now(), owner: 'dead' }))
    const results = [hub(dir), hub(dir)].map((h) => { try { h.start('mail-triage'); return 'ok' } catch (e) { return (e as Error).message } })
    expect(results.filter((r) => r === 'ok')).toHaveLength(1)
  })

  it('a live lock refuses a second run, a stale or dead one does not, and a finished run frees it', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'lock-'))
    dirs.push(dir)
    mkdirSync(join(dir, 'agent-locks'))
    const file = join(dir, 'agent-locks', 'mail-triage.json')
    writeFileSync(file, JSON.stringify({ pid: process.pid, startedAt: Date.now() }))
    expect(() => hub(dir).start('mail-triage')).toThrow('already running')
    writeFileSync(file, JSON.stringify({ pid: process.pid, startedAt: Date.now() - RUN_TIMEOUT_MS - 120_000 }))
    const h = hub(dir)
    h.start('mail-triage')
    for (let i = 0; i < 50 && existsSync(file); i++) await new Promise((r) => setTimeout(r, 20))
    expect(existsSync(file)).toBe(false)
  })
})

describe('ratings', () => {
  it('replaces a tap on the same card, keeps notes to one line, counts the baseline', () => {
    let list = withRating(undefined, { date: '2026-12-17', kind: 'triage', useful: true, ref: 'a' })
    list = withRating(list, { date: '2026-12-17', kind: 'triage', useful: false, ref: 'a', note: 'line one\nline two' })
    list = withRating(list, { date: '2026-12-17', kind: 'brief', useful: true, ref: 'b' })
    list = withRating(list, { date: '2026-12-17', kind: 'missed', missed: true, note: 'invoice' })
    expect(list).toHaveLength(3)
    expect(list[0].note).toBe('line one line two')
    const week = { week: '2026-W51', pins: [], ratings: list, log: [{ blockId: 'x', date: '2026-12-17', category: 'a', title: 'Inbox', start: '2026-12-17T08:00:00', plannedMin: 30, actualMin: 25, status: 'done' as const }, { blockId: 'y', date: '2026-12-17', category: 'a', title: 'Thesis', start: '2026-12-17T09:00:00', plannedMin: 60, actualMin: 60, status: 'done' as const }] }
    expect(summarizeBaseline(week)).toEqual({ minutes: 25, rated: 2, useful: 1, misses: 1 })
  })
  it('are written in the app-owned weekly file and read back, with the rest of the week kept', () => {
    const base = { week: '2026-W51', pins: [], log: [], notes: 'focus', ratings: withRating(undefined, { date: '2026-12-17', kind: 'missed', missed: true, note: 'x' }) }
    const text = serializeWeekly(base, DEFAULT_PREFERENCES.categories, true)
    const back = parseWeekly(text, '2026-W51')
    expect(back.ratings).toEqual(base.ratings)
    expect(back.notes).toBe('focus')
    expect(parseWeekly(serializeWeekly({ ...base, ratings: undefined }, DEFAULT_PREFERENCES.categories, true), '2026-W51').ratings).toBeUndefined()
  })
})
