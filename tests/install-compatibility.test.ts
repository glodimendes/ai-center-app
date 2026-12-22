import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { expect, it, vi } from 'vitest'
import { AGENT_OUTPUT_DIR, briefFile } from '@shared/paths'
import { Controller } from '../electron/main/controller'
import { FeedService } from '../electron/main/mcp/service'
import { Metrics } from '../electron/main/metrics'
import { loadSettings } from '../electron/main/settings'
import { VaultService } from '../electron/main/vault/service'

const { app, nativeTheme } = vi.hoisted(() => ({
  app: { isPackaged: true, getPath: vi.fn() },
  nativeTheme: { themeSource: 'system' }
}))
vi.mock('electron', () => ({ app, nativeTheme }))

it.each([false, true])('reads installed-format data (legacy Google credentials: %s) without rewriting it', (hasLegacyGoogleCredentials) => {
  const root = mkdtempSync(join(tmpdir(), 'planner-compatibility-'))
  const vaultPath = join(root, 'vault')
  const data = join(root, 'data')
  const date = '2026-12-21'
  const startedAt = `${date}T08:00:00.000Z`
  const plan = { blocks: [{ id: 'block', start: `${date}T09:00:00`, end: `${date}T10:00:00` }] }
  const synced = { block: { eventId: 'event', calendarId: 'planner', start: plan.blocks[0].start, end: plan.blocks[0].end } }
  const timer = { startedAt, category: 'General', title: 'Read notes', taskIds: ['known'] }
  const proposals = [{ id: 'proposal', vault: vaultPath, text: 'Review notes', source: 'fixture', created: startedAt }]
  const oldSettings = {
    vaultPath, autoCommit: false, calendarProvider: 'macos', hiddenCalendars: ['hidden'],
    ...(hasLegacyGoogleCredentials ? { googleClientId: 'fixture-id', googleClientSecret: 'fixture-secret' } : {})
  }
  const json = (value: unknown) => JSON.stringify(value, null, 2) + '\n'
  const usageFile = join(data, 'metrics', `${date}.jsonl`)
  const files = new Map([
    [join(data, 'settings.json'), json(oldSettings)],
    [join(data, 'plan-cache.json'), json({ vaultPath, plan, fullDay: date, prefsHash: 'saved' })],
    [join(data, 'sync-state.json'), json({ vaultPath, synced, dismissed: ['deleted'] })],
    [join(data, 'seen-tasks.json'), json({ vaultPath, ids: ['known'] })],
    [join(data, 'timer.json'), json(timer)],
    [join(data, 'proposals.json'), json(proposals)],
    [join(data, 'proposed-refs.json'), json(['saved-ref'])],
    [join(data, 'google-tokens.bin'), 'fixture encrypted bytes'],
    [usageFile, JSON.stringify({ t: startedAt, ev: 'startup' }) + '\n'],
    [join(vaultPath, briefFile(date)), `# Daily Brief ${date}\n\nWritten by fixture at ${startedAt}.\n\n## Priorities\n\nReview notes.\n`],
    [join(vaultPath, AGENT_OUTPUT_DIR, 'fixture', 'result.md'), '---\naicenter: result\nsource: fixture\ntitle: Notes\nstatus: new\n---\n\n# Notes\n\nReviewed notes.\n']
  ])
  const metrics = new Metrics()
  try {
    for (const [path, content] of files) {
      mkdirSync(dirname(path), { recursive: true })
      writeFileSync(path, content)
    }
    app.getPath.mockReturnValue(data)
    const settings = loadSettings()
    expect(settings).toMatchObject({ ...oldSettings, setupDone: true, appearance: 'system' })
    expect(settings.notifications).toBeUndefined()
    expect(settings.assistantSchedule).toBeUndefined()
    expect(settings.gmailClientId).toBeUndefined()
    expect(settings.gmailClientSecret).toBeUndefined()
    expect(settings.gmailTrainingOff).toBeUndefined()

    // Exercise the actual loaders without startup scheduling, watchers, or network activity.
    const loaders = Object.assign(Object.create(Controller.prototype), {
      settings,
      planCacheFile: () => join(data, 'plan-cache.json'),
      syncStateFile: () => join(data, 'sync-state.json'),
      seenFile: () => join(data, 'seen-tasks.json'),
      timerFile: () => join(data, 'timer.json')
    })
    loaders.loadPlanCache()
    loaders.loadSyncState()
    loaders.loadSeenTasks()
    loaders.loadTimer()
    expect(loaders).toMatchObject({ lastPlan: plan, lastFullDay: date, lastPrefsHash: 'saved', variant: { key: 'balanced' }, synced, dismissed: ['deleted'], seenTasks: new Set(['known']), timer })

    const vault = new VaultService(vaultPath, () => false, () => {})
    const feed = new FeedService({ dataDir: data, vault: () => vault, state: async () => { throw new Error('Unexpected state request') }, idle: async () => {}, changed: () => {} })
    expect(feed.feed()).toMatchObject({ proposals, results: [{ title: 'Notes', summary: 'Reviewed notes.' }] })
    expect(vault.brief(date).codex?.sections).toEqual([{ title: 'Priorities', body: 'Review notes.' }])
    metrics.init(dirname(usageFile))
    for (const [path, content] of files) expect(readFileSync(path, 'utf8'), path).toBe(content)
  } finally {
    metrics.close()
    rmSync(root, { recursive: true, force: true })
  }
})

it('keeps macOS sync records isolated when switching to Google and back', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'provider-switch-'))
  try {
    app.getPath.mockReturnValue(dir)
    const settings = { vaultPath: dir, calendarProvider: 'macos', planning: 'auto' }
    const start = '2026-12-22T12:00:00'
    const end = '2026-12-22T13:00:00'
    const synced = { block: { eventId: 'mac-event', calendarId: 'overlapping-cal-id', start, end } }
    const file = join(dir, 'sync-state.json')
    writeFileSync(file, JSON.stringify({ vaultPath: dir, synced, dismissed: ['previously-deleted'] }))
    const preferences = { protectedCalendars: [], syncDays: 7 }
    const dismissBlock = vi.fn()
    const unpin = vi.fn()
    const calendar = { id: 'overlapping-cal-id', name: 'Work', writable: true }
    const controller = Object.assign(Object.create(Controller.prototype), {
      settings,
      gmail: { configure: vi.fn() },
      google: { kind: 'google' },
      mac: { kind: 'macos' },
      syncStateFile: () => file,
      calendarGeneration: 0,
      events: [{ id: 'mac-event', calendarId: calendar.id, plannerBlockId: 'block', start, end }],
      unconfirmed: new Map(),
      push: vi.fn(),
      refreshCalendar: vi.fn(),
      pullRemote: vi.fn(),
      vault: { dismissBlock, unpin, state: () => ({ preferences, tasks: [] }) },
      currentPlan: () => ({ blocks: [{ id: 'block', start, end, title: 'Legacy block', kind: 'pinned', calendarName: 'Work', chunks: [] }] })
    })
    controller.loadSyncState()
    expect(controller.readSyncState()).toEqual({ macos: { vaultPath: dir, synced, dismissed: ['previously-deleted'] } })
    expect(controller.synced).toEqual(synced)
    expect(controller.dismissed).toEqual(['previously-deleted'])
    controller.adoptCalendarEdits(new Date('2026-12-21T00:00:00Z'), new Date('2026-12-24T00:00:00Z'), [calendar.id])
    expect(dismissBlock).not.toHaveBeenCalled()
    expect(unpin).not.toHaveBeenCalled()
    await controller.saveSettings({ calendarProvider: 'google' })
    expect(controller.synced).toEqual({})
    expect(controller.dismissed).toEqual([])
    expect(controller.otherProviderBlocks).toEqual(new Set(['block']))
    controller.calendar.calendars = [calendar]
    controller.adoptCalendarEdits(new Date('2026-12-21T00:00:00Z'), new Date('2026-12-24T00:00:00Z'), [calendar.id])
    expect(dismissBlock).not.toHaveBeenCalled()
    expect(unpin).not.toHaveBeenCalled()
    // A mirror might already be visible through Google when macOS was syncing that Google account.
    for (const events of [[], [{ id: 'google-event', calendarId: calendar.id, calendarName: 'Work', start, end, plannerBlockId: 'block' }]]) {
      controller.events = events
      expect(await controller.syncPreview('2026-12-22')).toEqual({ ops: [], problems: [] })
    }
    await controller.saveSettings({ calendarProvider: 'macos' })
    expect(controller.synced).toEqual(synced)
    expect(controller.dismissed).toEqual(['previously-deleted'])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

it.each([true, false])('removes the old Google sign-in only when the shared connection answers (%s)', async (answers) => {
  const dir = mkdtempSync(join(tmpdir(), 'old-google-'))
  try {
    app.getPath.mockReturnValue(dir)
    const token = join(dir, 'google-tokens.bin')
    writeFileSync(token, 'old')
    const controller = Object.assign(Object.create(Controller.prototype), {
      settings: { ...loadSettings(), googleClientSecret: 'fixture-secret' },
      executor: { call: vi.fn(async () => { if (!answers) throw new Error('Offline.') }) },
      push: vi.fn()
    })
    if (answers) await controller.cleanupOldGoogle()
    else await expect(controller.cleanupOldGoogle()).rejects.toThrow('Nothing was deleted')
    expect(existsSync(token)).toBe(!answers)
    expect('googleClientSecret' in controller.settings).toBe(!answers)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

it('persists the selected appearance and applies it to Electron', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'appearance-'))
  try {
    app.getPath.mockReturnValue(dir)
    const controller = Object.assign(Object.create(Controller.prototype), {
      settings: loadSettings(),
      gmail: { configure: vi.fn() },
      push: vi.fn()
    })
    for (const appearance of ['dark', 'light', 'system'] as const) {
      await controller.saveSettings({ appearance })
      expect(loadSettings().appearance).toBe(appearance)
      expect(nativeTheme.themeSource).toBe(appearance)
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
