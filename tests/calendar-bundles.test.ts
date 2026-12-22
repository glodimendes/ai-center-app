import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import { CalendarExecutor, parseChanges } from '../electron/main/executor/calendar'
import { GoogleCalendar, PLANNER_TAG } from '../electron/main/calendar/google'
import { SESSION_TOOLS, TOOLS } from '../electron/main/mcp/tools'

const start = '2026-12-21T12:00:00Z'
const end = '2026-12-21T13:00:00Z'
const create = { action: 'create', calendarId: 'work', title: 'Focus', start, end }
const calendars = [{ id: 'work', name: 'Work', color: '#fff', writable: true, primary: true }]
const dirs: string[] = []
afterEach(() => dirs.splice(0).forEach((path) => rmSync(path, { recursive: true, force: true })))

function fixture() {
  const dir = mkdtempSync(join(tmpdir(), 'calendar-bundles-'))
  dirs.push(dir)
  const audit = join(dir, 'audit.jsonl')
  const list = vi.fn(async () => calendars)
  const apply = vi.fn(async () => {})
  const event = vi.fn(async () => ({ title: 'Focus', start, end, etag: 'v1', allDay: false }))
  const executor = new CalendarExecutor({ calendars: list, applyBundleChange: apply, bundleEvent: event }, () => 'fixture-account', () => ['Protected'], audit)
  return { audit, apply, list, executor }
}

it('validates the maximum, actions and explicit offsets', () => {
  expect(parseChanges(Array.from({ length: 10 }, () => create))).toHaveLength(10)
  expect(() => parseChanges(Array.from({ length: 11 }, () => create))).toThrow('one to ten')
  expect(() => parseChanges([{ ...create, action: 'update' }])).toThrow('Unknown')
  expect(() => parseChanges([{ ...create, start: '2026-12-21T12:00:00' }])).toThrow('offsets')
})

it('refuses protected and read-only calendars on proposal and approval', async () => {
  const { executor, list, apply } = fixture()
  list.mockResolvedValueOnce([{ ...calendars[0], name: 'Protected work' }])
  await expect(executor.propose([create])).rejects.toThrow('protected')
  list.mockResolvedValueOnce([{ ...calendars[0], writable: false }])
  await expect(executor.propose([create])).rejects.toThrow('read-only')
  await executor.propose([create])
  list.mockResolvedValueOnce([{ ...calendars[0], writable: false }])
  const shown = executor.list()[0]
  await expect(executor.execute(shown, executor.approve(shown))).resolves.toMatchObject({ applied: 0, error: expect.stringContaining('read-only') })
  expect(apply).not.toHaveBeenCalled()
})

it.each(['move', 'delete'] as const)('refuses untagged events for %s', async (action) => {
  const get = vi.fn(async () => ({ data: { summary: 'Untagged', start: { dateTime: start }, end: { dateTime: end }, etag: 'v1' } }))
  const patch = vi.fn()
  const remove = vi.fn()
  const google = Object.assign(Object.create(GoogleCalendar.prototype), { need: async () => ({ events: { get, patch, delete: remove } }) }) as GoogleCalendar
  const change = { action, calendarId: 'work', eventId: 'event', start, end }
  await expect(google.applyBundleChange({ change, calendar: 'Work', before: { title: 'Untagged', start, end, etag: 'v1', allDay: false } }, 'tag')).rejects.toThrow('planner-tagged')
  expect(patch).not.toHaveBeenCalled()
  expect(remove).not.toHaveBeenCalled()
})

it('creates a tagged event with HTTP retry disabled', async () => {
  const insert = vi.fn(async () => ({ data: { id: 'new' } }))
  const google = Object.assign(Object.create(GoogleCalendar.prototype), { need: async () => ({ events: { insert } }) }) as GoogleCalendar
  await google.applyBundleChange({ change: { ...create, action: 'create' }, calendar: 'Work' }, 'bundle:fixture:0')
  expect(insert).toHaveBeenCalledWith(expect.objectContaining({
    requestBody: expect.objectContaining({ extendedProperties: { private: { [PLANNER_TAG]: 'bundle:fixture:0' } } })
  }), expect.objectContaining({ retry: false }))
})

it('exposes proposal only in agent sessions, writes only the reviewed bundle and stops without replay', async () => {
  const { executor, apply, audit } = fixture()
  expect(TOOLS.some(({ name }) => /calendar_(bundle|targets)/.test(name))).toBe(false)
  expect(SESSION_TOOLS.filter(({ name }) => name.includes('calendar')).map(({ name }) => name)).toEqual(['calendar_targets', 'propose_calendar_bundle'])
  await executor.propose([create, { ...create, title: 'Fails' }, { ...create, title: 'Skipped' }])
  expect(apply).not.toHaveBeenCalled()
  const shown = executor.list()[0]
  const changed = structuredClone(shown)
  changed.changes[0].calendar = 'Different'
  const ticket = executor.approve(shown)
  expect(() => executor.approve(changed)).toThrow('changed')
  await expect(executor.execute(changed, ticket)).rejects.toThrow('changed')
  expect(apply).not.toHaveBeenCalled()
  apply.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('Request failed'))
  await expect(executor.execute(shown, ticket)).resolves.toEqual({ applied: 1, error: 'Request failed' })
  await expect(executor.execute(shown, ticket)).rejects.toThrow('no longer available')
  expect(apply).toHaveBeenCalledTimes(2)
  expect(readFileSync(audit, 'utf8').trim().split('\n').map((line) => JSON.parse(line).outcome)).toEqual([
    'attempted', 'confirmed', 'attempted', 'failed or unconfirmed'
  ])
})

it('approves only selected original changes and consumes the proposal once', async () => {
  const { executor, apply } = fixture()
  await executor.propose([create, { ...create, title: 'Second' }, { ...create, title: 'Third' }])
  const bundle = executor.list()[0]
  const selected = { ...bundle, changes: [bundle.changes[1]] }
  expect(() => executor.approve({ ...selected, changes: [] })).toThrow('changed')
  expect(() => executor.approve({ ...selected, changes: [{ ...bundle.changes[1], calendar: 'Altered' }] })).toThrow('changed')
  const ticket = executor.approve(selected)
  await expect(executor.execute(bundle, ticket)).rejects.toThrow('changed')
  await expect(executor.execute(selected, ticket)).resolves.toEqual({ applied: 1 })
  expect(apply).toHaveBeenCalledTimes(1)
  expect(apply).toHaveBeenCalledWith(bundle.changes[1], expect.any(String))
  await expect(executor.execute(selected, ticket)).rejects.toThrow('no longer available')
})

const ipc = vi.hoisted(() => ({ exposeInMainWorld: vi.fn(), invoke: vi.fn() }))
vi.mock('electron', () => ({ contextBridge: ipc, ipcRenderer: ipc }))

it('requires user activation in the preload before sending an approval to the main window handler', async () => {
  await import('../electron/preload/index')
  const bridge = ipc.exposeInMainWorld.mock.calls.find(([name]) => name === 'calendarBundles')?.[1]
  const bundle = { id: 'fixture', changes: [] }
  expect(bridge).toBeDefined()
  vi.stubGlobal('navigator', { userActivation: { isActive: false } })
  try {
    expect(() => bridge.accept(bundle)).toThrow('Accept the bundle in the app window')
    expect(ipc.invoke).not.toHaveBeenCalled()
    vi.stubGlobal('navigator', { userActivation: { isActive: true } })
    bridge.accept(bundle)
    expect(ipc.invoke).toHaveBeenCalledWith('calendar-bundles', { accept: bundle })
  } finally {
    vi.unstubAllGlobals()
  }
})

it('refuses a move that changes a timed event into an all-day event', async () => {
  const { executor, apply } = fixture()
  await expect(executor.propose([{ action: 'move', calendarId: 'work', eventId: 'event', start: '2026-12-21', end: '2026-12-22' }])).rejects.toThrow('Keep the event timed or all-day')
  expect(apply).not.toHaveBeenCalled()
})

it('refuses a stale etag before writing a planner event', async () => {
  const get = vi.fn(async () => ({ data: {
    summary: 'Focus', start: { dateTime: start }, end: { dateTime: end }, etag: 'v2',
    extendedProperties: { private: { [PLANNER_TAG]: 'fixture' } }
  } }))
  const patch = vi.fn()
  const google = Object.assign(Object.create(GoogleCalendar.prototype), { need: async () => ({ events: { get, patch } }) }) as GoogleCalendar
  const change = { action: 'move' as const, calendarId: 'work', eventId: 'event', start, end }
  await expect(google.applyBundleChange({ change, calendar: 'Work', before: { title: 'Focus', start, end, etag: 'v1', allDay: false } }, 'tag')).rejects.toThrow('changed since review')
  expect(patch).not.toHaveBeenCalled()
})
