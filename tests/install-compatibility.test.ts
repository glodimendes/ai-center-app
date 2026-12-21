import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { expect, it, vi } from 'vitest'
import { AGENT_OUTPUT_DIR, briefFile } from '@shared/paths'
import { Controller } from '../electron/main/controller'
import { GoogleCalendar } from '../electron/main/calendar/google'
import { FeedService } from '../electron/main/mcp/service'
import { Metrics } from '../electron/main/metrics'
import { loadSettings } from '../electron/main/settings'
import { VaultService } from '../electron/main/vault/service'

const { app, safeStorage } = vi.hoisted(() => ({
  app: { isPackaged: true, getPath: vi.fn() },
  safeStorage: { isEncryptionAvailable: () => true, decryptString: vi.fn() }
}))
vi.mock('electron', () => ({ app, safeStorage }))

it('reads copies of installed-format data without rewriting them', () => {
  const root = mkdtempSync(join(tmpdir(), 'planner-compatibility-'))
  const vaultPath = join(root, 'vault')
  const data = join(root, 'data')
  const date = '2026-12-21'
  const startedAt = `${date}T08:00:00.000Z`
  const plan = { blocks: [{ id: 'block', start: `${date}T09:00:00`, end: `${date}T10:00:00` }] }
  const synced = { block: { eventId: 'event', calendarId: 'planner', start: plan.blocks[0].start, end: plan.blocks[0].end } }
  const timer = { startedAt, category: 'General', title: 'Read notes', taskIds: ['known'] }
  const proposals = [{ id: 'proposal', vault: vaultPath, text: 'Review notes', source: 'fixture', created: startedAt }]
  const oldSettings = { vaultPath, autoCommit: false, calendarProvider: 'google', hiddenCalendars: ['hidden'], googleClientId: 'fixture-id', googleClientSecret: 'fixture-secret' }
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
    safeStorage.decryptString.mockReturnValue(json({ refresh_token: 'fixture-refresh' }))
    const settings = loadSettings()
    expect(settings).toMatchObject({ ...oldSettings, setupDone: true })
    expect(settings.notifications).toBeUndefined()
    expect(settings.assistantSchedule).toBeUndefined()
    expect(settings.gmailClientId).toBeUndefined()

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
    expect(new GoogleCalendar(settings.googleClientId, settings.googleClientSecret).connected).toBe(true)
    expect(safeStorage.decryptString).toHaveBeenCalledWith(Buffer.from('fixture encrypted bytes'))
    metrics.init(dirname(usageFile))
    for (const [path, content] of files) expect(readFileSync(path, 'utf8'), path).toBe(content)
  } finally {
    metrics.close()
    rmSync(root, { recursive: true, force: true })
  }
})
