import type { CalendarBundle } from '@shared/calendar-bundles'
import type { ExecutorClient } from './executor/client'
import { createHash } from 'node:crypto'
import { execFile } from 'node:child_process'
import { app, BrowserWindow, dialog, nativeTheme, shell } from 'electron'
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, writeFileSync } from 'node:fs'
import { metrics, startedAt } from './metrics'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { Api, AppState, EstimateSuggestion, NewEvent, PlanOption, PlanVariant, Wish, WishThread } from '@shared/api'
import type { Block, CalEvent, CalendarStatus, ContextResult, Pin, Plan, Settings, SyncOp, Task, VaultState } from '@shared/types'
import { NO_AREA, noAreaCategory } from '@shared/categories'
import { RECORDED_PREFIX, isAppOnlyLog, recordLog, type TimeRecord, type Timer } from '@shared/record'
import { addDays, isoDate, isoWeek, localISO, parseDate, startOfDay, weekStart } from '@shared/time'
import { nextOccurrence } from '@shared/repeat'
import { HOME_LAYOUT_FILE } from '@shared/paths'
import { HOME_LAYOUT_TEXT, parseHome } from '@shared/home'
import { VaultService } from './vault/service'
import { FeedService } from './mcp/service'
import { importQueue, startBridge } from './mcp/bridge'
import { connectInfo, installSkill } from './mcp/connect'
import { dueEndMs } from '@shared/deadline'
import { notificationDay } from '@shared/notifications'
import { ProactiveNotifications } from './notifications'
import { AgentHub } from './agents/hub'
import type { Rating } from '@shared/ratings'
import { assistantSettings, assistantTick, type AssistantSlot, type SlotRun } from '@shared/schedule'
import { RED_TEAM_ROLE_ID } from '@shared/roles'
import { gmailGate } from './mail/gmail-gate'
import { ensureAgentClaudeDir, isSignedIn, signInCommand, terminalArgs } from './agents/login'
import { resolveBinary } from './ai/engines/process'
import { FixtureSource } from './mail/broker'
import type { ResultStatus } from '@shared/feed'
import { clockNow, currentZone, isZoned, rewall, sameClock, setTrips, toUtc, toWall, type Clock, type ZoneHistory } from '@shared/zones'
import { MacCalendar } from './calendar/macos'
import type { CalendarProvider } from './calendar/provider'
import { blockOps, buildSyncDiff, newEventProblem, protectedCalendar } from './calendar/sync'
import { calendarEdits } from './calendar/adopt'
import { plan } from './scheduler/plan'
import { needsFullPlan, planningDay } from './scheduler/cadence'
import { PLAN_VARIANTS, applyVariant, planMetrics } from './scheduler/variants'
import { appearanceOf } from '@shared/appearance'
import { loadSettings, saveSettings } from './settings'
import { hasOldGoogleSignIn, removeOldGoogleToken, withoutOldGoogleKeys } from './legacy-google'
import { applyCleanup, scanCleanup, undoCleanup, type Held } from './cleanup'
import { cleanupKey, retentionOf, type CleanupPreview } from '@shared/cleanup'
import { ContextSession } from './context/session'
import { detectCli } from './ai/cli'
import { createStarterVault } from './vault/starter'
import { initRepo } from './vault/git'
import { checkFramework, ensureFrameworkDirs, missingFiles } from './vault/framework'
import type { CliInfo } from '@shared/engines'
import { askJson } from './context/ask'
import { sanitizeWrap, wrapPrompt } from './context/wrapup'
import { describeWish, focusPins, keepToDays, namedDays, sanitizeWish, weeksWithWish, wishPrompt } from './scheduler/wish'

/** An event with changes under way: as last confirmed (undefined once deleted), and the changes on top. */
interface Unconfirmed {
  confirmed?: CalEvent
  shownId: string
  changes: { change: Partial<CalEvent> | null }[]
}

/** The plan without the coming blocks of some days, so planning again moves nothing else. */
const withoutDays = (p: Plan, days: string[], now: Date): Plan => ({ ...p, blocks: p.blocks.filter((b) => !days.includes(b.start.slice(0, 10)) || new Date(b.start) <= now) })

/** What a preview puts on the calendar from `now` on; ids aside, which a re-plan renumbers. */
const reviewKey = (blocks: Block[], now: number) => JSON.stringify(blocks
  .filter((b) => b.kind !== 'break' && new Date(b.start).getTime() >= now)
  .map((b) => JSON.stringify([b.start, b.end, b.kind, b.category, b.title, b.calendarName, b.eventId, b.chunks.filter((c) => c.minutes > 0).map((c) => `${c.taskId}:${c.minutes}`).sort()]))
  .sort())

/** `reviewKey` leaves started blocks out, so an addition that started while the panel stayed open is checked on its own. */
const hasStarted = (add: Block[], now: number) => add.some((b) => new Date(b.start).getTime() < now)

/** Whether the focus pins Accept would write are exactly the reviewed ones (the preview's own, stamped `preview`): `reviewKey` skips started blocks, so a reviewed pin that began, with nothing left to replace it, is caught here. */
const samePins = (reviewed: Block[], pins: Pin[]) => {
  const key = (list: { start: string; end: string; title: string }[]) => JSON.stringify(list.map((x) => [x.start, x.end, x.title]).sort())
  return key(reviewed.filter((b) => b.kind === 'pinned' && /^wish:[^:]+:preview:/.test(b.id))) === key(pins)
}

/** Whether all of `add` that `acceptBlocks` would write is what the fresh plan adds: the list comes from the window, apart from the reviewed plan. */
function fromPlan(add: Block[], fresh: Block[], current: Block[]) {
  const what = (b: Block) => JSON.stringify([b.kind === 'container' ? b.id : '', b.start, b.end, b.kind, b.category, b.title, b.calendarName, b.eventId])
  const times = (b: Block) => b.chunks.map((c) => `${c.taskId}:${c.minutes}`)
  const left = [...fresh]
  return add.every((b) => {
    if (b.kind !== 'proposed' && b.kind !== 'topup' && b.kind !== 'container') return true
    const i = left.findIndex((f) => {
      if (what(f) !== what(b)) return false
      if (b.kind !== 'container') return JSON.stringify(times(f).sort()) === JSON.stringify(times(b).sort())
      // Only tasks the event doesn't hold yet.
      const has = times(f)
      const held = new Set(current.find((o) => o.id === b.id)?.chunks.map((c) => c.taskId))
      return b.chunks.every((c) => c.minutes <= 0 || (has.includes(`${c.taskId}:${c.minutes}`) && !held.has(c.taskId)))
    })
    // Each block of the plan is added once.
    return i >= 0 && Boolean(left.splice(i, 1))
  })
}

const OUTSIDE_WINDOW = 'I can only plan the next 14 days, so nothing is proposed. Name a day in that range.'

/** Owns vault, calendar and the current plan; implements the renderer API. */
const UPCOMPUTER_BUNDLE = 'computer.up.upcomputer'
const UPCOMPUTER_SCHEME = 'upcomputer'

export class Controller implements Api {
  private settings: Settings = loadSettings()
  private vault!: VaultService
  private mac = new MacCalendar()
  private calendar: CalendarStatus = { provider: 'macos', connected: false, configured: false, calendars: [] }
  /** Active calendar backend: macOS Calendar by default, Google directly as the alternative. */
  private get cal(): CalendarProvider {
    return this.settings.calendarProvider === 'google' ? this.google : this.mac
  }
  private events: CalEvent[] = []
  private refreshTimer: NodeJS.Timeout | null = null
  private pulling: Promise<boolean> | null = null
  private lastPull = 0
  private calendarGeneration = 0
  private syncApproval?: { generation: number; ops: Set<string> }
  private context = new ContextSession(() => this.vault, () => this.settings.contextEngine, (line) => this.emit('context-progress', line))
  private feed = new FeedService({
    dataDir: app.getPath('userData'),
    vault: () => this.vault,
    state: () => this.getState(),
    idle: async () => void (await this.context.running),
    changed: () => this.push()
  })
  private usesGmail(roleId: string) {
    if (!app.isPackaged && roleId === 'chat') return false
    return roleId !== RED_TEAM_ROLE_ID && (app.isPackaged || this.settings.mailSource === 'gmail')
  }

  private notifications = new ProactiveNotifications(join(app.getPath('userData'), 'notifications.json'), () => this.settings.notifications, () => this.focusMain())
  private deadlineDay = ''

  // Agent runs share the same read-only broker for Gmail and the dev mailbox.
  private agents = new AgentHub({
    dataDir: app.getPath('userData'),
    binary: process.execPath,
    script: join(app.getAppPath(), 'out/main/mcp-server.js'),
    feed: this.feed.call,
    notifyTriage: (category, path, now) => this.notifications.check(category, now, path),
    proposeCalendarBundle: (changes, source) => this.executor.call('proposeBundle', this.bundleContext(), changes, source),
    calendarTargets: () => {
      if (!this.calendarBundleScope()) throw new Error('Connect Google and select Google Calendar first.')
      return {
        // Only calendars a bundle may write to, and the user's zone, so the model neither picks a refused calendar nor reads times as UTC.
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        now: new Date().toString(),
        calendars: this.calendar.calendars.filter(({ name, writable }) => writable && !protectedCalendar(name, this.vault.preferences.protectedCalendars))
          .map(({ id, name }) => ({ id, name })),
        events: this.events.filter((event) => event.plannerBlockId || event.calendarBundleEvent).slice(0, 200)
          .map(({ id, calendarId, title, start, end, allDay }) => ({ id, calendarId, title, start, end, allDay }))
      }
    },
    proposeMailDraft: (draft) => this.executor.call('proposeMail', draft),
    assistantScope: () => this.assistantScope(),
    chatContext: (date) => this.feed.today(date, false, true),
    assistantContext: (now) => this.feed.today(isoDate(now), true),
    mailSource: (roleId) => {
      const dir = join(app.getPath('userData'), 'mail-fixtures')
      // Gmail only when the user chose it; the red-team variant always reads the made-up mailbox.
      if (this.usesGmail(roleId)) {
        return this.executor.call('mailSnapshot', this.settings.gmailQuery).then(({ account, list, messages }) => ({
          account,
          list: () => list,
          get(id: string) {
            const mail = messages.find((message) => message.id === id)
            if (!mail) throw new Error('No such mail.')
            return mail
          }
        }))
      }
      return !app.isPackaged && FixtureSource.exists(dir) ? new FixtureSource(dir) : null
    },
    mailGate: (roleId) => (this.usesGmail(roleId) ? gmailGate({ connected: this.gmail.connected, trainingOff: this.settings.gmailTrainingOff }) : null),
    redTeam: !app.isPackaged && process.env.AI_CENTER_REDTEAM === '1',
    changed: () => this.push()
  })
  private calendarProxy(): CalendarProvider {
    const thisController = this
    return {
      kind: 'google',
      get configured() { return thisController.gmailConfigured },
      get connected() { return thisController.gmail.connected },
      connect: () => this.connectGmail(),
      disconnect: () => this.disconnectGmail(),
      calendars: () => this.executor.call('calendars'),
      events: (...args) => this.executor.call('events', ...args),
      insert: (...args) => this.executor.call('insert', ...args),
      patch: (calendarId, eventId, event) => this.executor.call('patch', calendarId, eventId, event),
      remove: (...args) => this.executor.call('remove', ...args),
      userInsert: (...args) => this.executor.call('userInsert', ...args),
      userUpdate: (...args) => this.executor.call('userUpdate', ...args),
      userRemove: (...args) => this.executor.call('userRemove', ...args)
    }
  }

  private google = this.calendarProxy()

  private get gmailConfigured() { return Boolean(this.settings.gmailClientId) }

  private calendarBundleScope = () => this.cal === this.google && this.google.connected && this.gmail.account
    ? JSON.stringify([this.settings.vaultPath, this.gmail.account, this.calendarGeneration]) : undefined

  private bundleContext() {
    return { scope: this.calendarBundleScope(), protectedNames: this.vault.preferences.protectedCalendars }
  }

  listCalendarBundles() {
    return this.executor.call('listBundles', this.bundleContext())
  }

  rejectCalendarBundle(id: string) {
    return this.executor.call('rejectBundle', this.bundleContext(), id)
  }

  async confirmCalendarBundle(bundle: CalendarBundle) {
    const ticket = await this.executor.call('approveBundle', this.bundleContext(), bundle)
    const result = await this.queueWrite(() => this.executor.call('confirmBundle', this.bundleContext(), bundle, ticket))
    await this.refreshCalendar()
    return result
  }
  private mcp: ReturnType<typeof startBridge> | null = null
  private cli: CliInfo[] = []
  // Plan stability: full re-plans only on demand, once per day, or when preferences change.
  // Everything else is incremental (existing blocks stay put; only their contents refresh).
  private lastPlan: Plan | null = null
  private lastFullDay = ''
  private lastPrefsHash = ''
  private forceFull = false
  /** Strategy picked in Re-plan options; full re-plans keep using it until another is applied. */
  private variant: { key: PlanVariant; seed?: number } = { key: 'balanced' }
  // Calendar edits win: what was last synced, so moves/deletions made in the calendar can be detected.
  private synced: Record<string, { eventId?: string; calendarId: string; start: string; end: string }> = {}
  private dismissed: string[] = []
  private pushQueued = false
  private stateBuilds = 0
  /** Task ids already known (created by the app, or reviewed); others are new from outside. Null until seeded. */
  private seenTasks: Set<string> | null = null
  private lastCacheText = ''
  private writeQueue: Promise<unknown> = Promise.resolve()
  /** Events with changes on screen that the calendar hasn't confirmed, by calendar and event id. */
  private unconfirmed = new Map<string, Unconfirmed>()
  /** Calendar writes in flight, and how many have finished. */
  private writing = 0
  private writes = 0
  private refreshSeq = 0
  private appliedFull = 0
  /** Dates on screen that reach outside the usual event window. */
  private viewed: { from: Date; to: Date } | null = null
  /** The clock the plan, synced blocks and events held in memory are written in. */
  private clock!: Clock

  constructor(
    private executor: ExecutorClient,
    private gmail: { connected: boolean; account?: string },
    private broadcast: (state: AppState) => void,
    private emit: (channel: string, payload: unknown) => void,
    private focusMain: () => void = () => {}
  ) {
    void this.executor.call('configure', this.settings.gmailClientId, this.settings.gmailClientSecret).catch(() => {})
    nativeTheme.themeSource = appearanceOf(this.settings.appearance)
    setTrips(this.settings.trips)
    this.clock = clockNow()
    this.loadPlanCache()
    this.loadSyncState()
    this.loadTimer()
    this.openVault()
    this.seedMailFixtures()
    this.mcp = startBridge(app.getPath('userData'), this.agents.dispatch)
    void importQueue(app.getPath('userData'), this.feed.call).catch((err) => console.error('[mcp]', err))
    this.refreshTimer = setInterval(() => void this.refreshCalendar().catch(() => {}), 10 * 60_000)
    this.scheduleTick()
    this.scheduleTimer = setInterval(() => this.scheduleTick(), 30_000)
    void detectCli().then((cli) => ((this.cli = cli), this.push()))
  }

  /** `chosen`: the user just picked this folder, so it gets the framework files it lacks (never overwriting one). */
  private openVault(chosen = false) {
    void this.vault?.close()
    this.setupAdded = []
    // A vault folder that doesn't exist yet (the default starter vault on first run) is created with a few example files.
    if (!existsSync(this.settings.vaultPath)) {
      createStarterVault(this.settings.vaultPath)
      initRepo(this.settings.vaultPath, 'AI Center starter vault')
    }
    this.vault = new VaultService(this.settings.vaultPath, () => this.settings.autoCommit, () => this.push())
    if (chosen) this.setupAdded = this.addMissingFramework()
    this.loadSeenTasks()
    this.vault.deadlineZone = () => this.settings.deadlineZone || undefined
    this.vault.onOwnTaskIds = (ids) => {
      if (!ids.length || !this.seenTasks) return
      for (const id of ids) this.seenTasks.add(id)
      this.saveSeenTasks()
    }
    this.vault.startWatching()
  }

  // --- vault setup (framework files) ----------------------------------------
  private setupAdded: string[] = []

  private addMissingFramework(): string[] {
    const files = missingFiles(this.settings.vaultPath)
    ensureFrameworkDirs(this.settings.vaultPath)
    if (files.length) this.vault.writeFramework(files, 'add AI Center framework files')
    return files.map((f) => f.path)
  }

  async checkSetup() {
    this.push()
    return { ...checkFramework(this.settings.vaultPath), added: this.setupAdded }
  }

  async applySetup() {
    const done = this.addMissingFramework()
    this.push()
    return done
  }

  private planCacheFile = () => join(app.getPath('userData'), 'plan-cache.json')

  private loadPlanCache() {
    try {
      if (!existsSync(this.planCacheFile())) return
      const c = JSON.parse(readFileSync(this.planCacheFile(), 'utf8'))
      if (c.vaultPath !== this.settings.vaultPath) return
      const from = savedClock(c)
      if (c.plan && from) c.plan.blocks = c.plan.blocks.map((b: Plan['blocks'][number]) => moveClock(b, from))
      // Written under another clock: what's ahead is planned again.
      if (from && !sameClock(from, this.clock)) this.forceFull = true
      Object.assign(this, { lastPlan: c.plan, lastFullDay: c.fullDay, lastPrefsHash: c.prefsHash, variant: c.variant ?? { key: 'balanced' } })
    } catch {
      /* start fresh */
    }
  }

  private seenFile = () => join(app.getPath('userData'), 'seen-tasks.json')

  private loadSeenTasks() {
    this.seenTasks = null
    try {
      if (!existsSync(this.seenFile())) return
      const c = JSON.parse(readFileSync(this.seenFile(), 'utf8'))
      if (c.vaultPath === this.settings.vaultPath) this.seenTasks = new Set(c.ids)
    } catch {
      /* seeded again from the current file */
    }
  }

  private saveSeenTasks() {
    // Bounded: renamed or removed tasks leave stale ids behind.
    const ids = [...this.seenTasks!].slice(-5000)
    void writeFile(this.seenFile(), JSON.stringify({ vaultPath: this.settings.vaultPath, ids })).catch(() => {})
  }

  /** New from outside: open tasks not created by the app and not reviewed. The first run knows everything. */
  private newTaskIds(vault: VaultState): string[] {
    if (!this.seenTasks) {
      this.seenTasks = new Set(vault.tasks.map((t) => t.id))
      this.saveSeenTasks()
      return []
    }
    return vault.tasks.filter((t) => !t.done && !this.seenTasks!.has(t.id)).map((t) => t.id)
  }

  async acknowledgeTasks(ids: string[]) {
    if (!this.seenTasks) return
    for (const id of ids) this.seenTasks.add(id)
    this.saveSeenTasks()
    this.push()
  }

  private syncStateFile = () => join(app.getPath('userData'), 'sync-state.json')

  private readSyncState() {
    if (!existsSync(this.syncStateFile())) return {}
    const disk = JSON.parse(readFileSync(this.syncStateFile(), 'utf8'))
    if (disk.vaultPath !== this.settings.vaultPath) return {}
    return disk.providers ?? { [this.settings.calendarProvider ?? 'macos']: disk }
  }

  private otherProviderBlocks = new Set<string>()

  private loadSyncState() {
    this.synced = {}
    this.dismissed = []
    this.otherProviderBlocks = new Set()
    try {
      const provider = this.settings.calendarProvider ?? 'macos'
      const states = this.readSyncState()
      this.otherProviderBlocks = new Set(Object.keys(states[provider === 'google' ? 'macos' : 'google']?.synced ?? {}))
      const c = states[provider]
      if (!c) return
      const from = savedClock(c)
      this.synced = Object.fromEntries(Object.entries((c.synced ?? {}) as Controller['synced']).map(([id, x]) => [id, from ? moveClock(x, from) : x]))
      this.dismissed = c.dismissed ?? []
    } catch {
      /* start fresh */
    }
  }

  private saveSyncState(required = false) {
    // Forget dismissals older than a week (ids start with their date, e.g. 2026-11-09:thesis:1).
    const cutoff = isoDate(addDays(new Date(), -7))
    this.dismissed = this.dismissed.filter((id) => (id.match(/\d{4}-\d{2}-\d{2}/)?.[0] ?? '9999') >= cutoff)
    try {
      writeFileSync(this.syncStateFile(), JSON.stringify({ vaultPath: this.settings.vaultPath, providers: { ...this.readSyncState(), [this.settings.calendarProvider ?? 'macos']: { clock: this.clock, synced: this.synced, dismissed: this.dismissed } } }))
    } catch (error) {
      if (required) throw error
    }
  }

  /**
   * Your calendar edits win over the plan. A planner event moved or resized in the calendar becomes a
   * pin at its new time; one deleted there is dismissed and its work is planned elsewhere.
   */
  private adoptCalendarEdits(from: Date, to: Date, loadedCalendarIds: string[]) {
    const edits = calendarEdits(this.synced, this.events, { from, to }, loadedCalendarIds, new Date())
    for (const d of edits.deleted) {
      this.dismissed.push(d.blockId)
      // Like removing it in the app: with auto planning its time stays empty until Re-plan.
      this.vault.dismissBlock(d.blockId, localISO(new Date(d.start)), `${d.blockId} (deleted in calendar)`, this.manual ? undefined : localISO(new Date(d.end)))
      this.vault.unpin(d.blockId)
    }
    for (const id of edits.forget) delete this.synced[id]
    for (const { blockId, event: ev } of edits.moved) {
      const block = this.lastPlan?.blocks.find((b) => b.id === blockId)
      const category = block?.category ?? this.vault.preferences.categories.find((c) => c.calendar === ev.calendarName)?.key ?? 'other'
      this.vault.pin({
        blockId,
        category,
        title: ev.title,
        start: localISO(new Date(ev.start)),
        end: localISO(new Date(ev.end)),
        taskIds: block?.chunks.map((c) => c.taskId) ?? []
      })
      this.synced[blockId] = { ...this.synced[blockId], start: ev.start, end: ev.end }
    }
    if (edits.forget.length || edits.moved.length) this.saveSyncState()
  }

  private planningDay = () => planningDay(new Date())

  /** Manual planning (default): time is planned only when asked, and a slot made by hand is written at once. */
  private get manual() {
    return this.settings.planning !== 'auto'
  }

  /** Coming from auto planning: what Sync already put ahead in the calendar stays, as the user's own blocks. */
  private keepSynced(v: VaultState): VaultState {
    if (this.context.running || !this.lastPlan) return v
    const weeks = Object.values(v.weeks)
    const held = new Set(weeks.flatMap((w) => [...w.pins.map((p) => p.blockId), ...(w.overrides?.dismissed ?? [])]))
    const now = Date.now()
    const keep = this.lastPlan.blocks.filter((b) => (b.kind === 'proposed' || b.kind === 'topup') && (this.synced[b.id] || this.otherProviderBlocks.has(b.id)) && !held.has(b.id) && !this.dismissed.includes(b.id) && new Date(b.end).getTime() > now)
    if (!keep.length) return v
    for (const b of keep) this.vault.pin({ blockId: b.id, category: b.category, title: b.title, start: b.start, end: b.end, taskIds: b.chunks.map((c) => c.taskId), ...this.ownCalendar(b) })
    return this.vault.state()
  }

  /** The pin field that keeps a block in a calendar other than its area's. */
  private ownCalendar(b: { category: string; calendarName: string }): { calendar?: string } {
    const cats = this.vault.preferences.categories
    const usual = (b.category === NO_AREA ? noAreaCategory(cats) : cats.find((c) => c.key === b.category))?.calendar
    return b.calendarName && b.calendarName !== usual ? { calendar: b.calendarName } : {}
  }

  /**
   * Auto planning after a request that named days: the other days stay as accepted until something the plan
   * is made from changes (tasks, the weekly files, calendar events) or the next full plan.
   */
  private kept?: { days: string[]; key: string }

  private keptKey(v: VaultState) {
    const from = startOfDay(new Date())
    const to = addDays(from, v.preferences.horizonDays)
    const events = this.events.filter((e) => !e.plannerBlockId && new Date(e.end) > from && new Date(e.start) < to)
    return JSON.stringify([v.tasks, v.weeks, events, this.settings.eventAvailability, this.dismissed])
  }

  private computePlan(input: VaultState): Plan {
    const v = this.manual ? this.keepSynced(input) : input
    const now = new Date()
    const day = this.planningDay()
    const prefsHash = JSON.stringify(v.preferences)
    const full = needsFullPlan({ forced: this.forceFull, hasPlan: Boolean(this.lastPlan), lastFullDay: this.lastFullDay, lastPrefsHash: this.lastPrefsHash, now, prefsHash })
    if (full || this.manual || this.kept?.key !== this.keptKey(v)) this.kept = undefined
    const p = this.runPlan(v, this.manual ? { key: 'balanced' } : this.variant, now, full, !this.manual, this.lastPlan, this.kept?.days)
    if (full) {
      this.lastFullDay = day
      this.lastPrefsHash = prefsHash
      this.forceFull = false
    }
    this.lastPlan = p
    const cache = JSON.stringify({ vaultPath: this.settings.vaultPath, clock: this.clock, plan: p, fullDay: this.lastFullDay, prefsHash: this.lastPrefsHash, variant: this.variant })
    if (cache !== this.lastCacheText) {
      this.lastCacheText = cache
      void writeFile(this.planCacheFile(), cache).catch(() => {}) // cache is best effort
    }
    return p
  }

  private runPlan(v: VaultState, variant: { key: PlanVariant; seed?: number }, now: Date, full: boolean, placeTasks = true, previous = this.lastPlan, onlyDays?: string[]): Plan {
    return plan({
      placeTasks,
      onlyDays,
      tasks: v.tasks,
      events: this.events,
      prefs: applyVariant(v.preferences, variant.key),
      weeks: v.weeks,
      now,
      previous,
      anchorFuture: !full,
      excludeIds: this.dismissed,
      eventAvailability: this.settings.eventAvailability,
      fullPlannedAt: full ? undefined : previous!.fullPlannedAt,
      seed: variant.seed
    })
  }

  async planOption(key: PlanVariant, seed?: number): Promise<PlanOption> {
    const v = this.vault.state()
    const now = new Date()
    // Previewed as Re-plan would do it: held time is released.
    const weeks = Object.fromEntries(Object.entries(v.weeks).map(([k, w]) => [k, { ...w, overrides: w.overrides && { ...w.overrides, holds: [] } }]))
    const p = this.runPlan({ ...v, weeks }, { key, seed }, now, true)
    const meta = PLAN_VARIANTS.find((x) => x.key === key)!
    return { ...meta, seed, plan: p, metrics: planMetrics(p, v.preferences, this.events, now) }
  }

  /** Headings of the todo list as "A › B", for wishes that name a project. */
  private headings(v: VaultState) {
    return [...new Set(v.sections.map((sec) => sec.path.join(' › ')))]
  }

  /** Time already taken on the calendar (busy events) and by pinned blocks, in epoch ms. */
  private busySpans(v: VaultState) {
    const ignored = new Set(v.preferences.ignoreCalendars)
    const free = (e: CalEvent) => {
      const o = this.settings.eventAvailability?.[`${e.calendarId}:${e.id}`]
      return o ? o === 'free' : Boolean(e.free) || ignored.has(e.calendarName)
    }
    const events = this.events.filter((e) => !e.allDay && !e.plannerBlockId && !free(e)).map((e) => ({ s: new Date(e.start).getTime(), e: new Date(e.end).getTime() }))
    const pins = Object.values(v.weeks).flatMap((w) => w.pins.map((p) => ({ s: new Date(p.start).getTime(), e: new Date(p.end).getTime() })))
    return [...events, ...pins]
  }

  async planWish(text: string, thread?: WishThread) {
    const v = this.vault.state()
    const now = new Date()
    const headings = this.headings(v)
    const before = thread && { said: thread.said.map(String), wish: thread.wish && sanitizeWish(thread.wish, v.preferences, now, headings) }
    // The days come from the user's own words, never the model; a follow-up that names none keeps them.
    const named = namedDays(text, now)
    const earlier = before?.wish?.days
    // Days that can't be planned end here: an unrestricted plan is not what was asked.
    if (named === 'unsupported' || (named?.length === 0 && thread?.wish?.days?.length && !earlier)) throw new Error(OUTSIDE_WINDOW)
    const wish = sanitizeWish(await askJson<unknown>(this.settings.askEngine, wishPrompt(text, v.preferences, now, headings, before)), v.preferences, now, headings)
    wish.days = named === null ? undefined : named.length ? named : earlier
    return this.previewWish(keepToDays(wish, this.manual), v, now)
  }

  /** What accepting a wish would give with these inputs. Saves nothing. */
  private previewWish(asked: Wish, v: VaultState, now: Date) {
    const { days } = asked
    const pins = focusPins(asked, v.tasks, this.busySpans(v), 'preview', now.getTime())
    const unchanged = !asked.limits.length && !asked.hours.length && !pins.length && !asked.strategy
    const weeks = weeksWithWish(v.weeks, asked, v.preferences, 'preview', pins)
    // As Accept would release it: the named days' held time, else all of it.
    const freed = Object.fromEntries(Object.entries(weeks).map(([k, w]) => [k, { ...w, overrides: w.overrides && { ...w.overrides, holds: days ? (w.overrides.holds ?? []).filter((h) => !days.includes(h.start.slice(0, 10))) : [] } }]))
    // Without a strategy of its own, Accept keeps the current one, shuffle included.
    const variant = asked.strategy ? { key: asked.strategy } : this.variant
    const { key } = variant
    // Named days are planned anew around what every other day already has.
    let p = this.runPlan({ ...v, weeks: freed }, variant, now, !days || this.manual, true, days ? withoutDays(this.currentPlan(), days, now) : this.lastPlan, days)
    // Planning on request: what one day can't hold was never going to be placed elsewhere.
    if (days && this.manual) p = { ...p, warnings: p.warnings.filter((w) => w.kind !== 'unscheduled') }
    const meta = PLAN_VARIANTS.find((x) => x.key === key)!
    const option: PlanOption = { ...meta, label: 'Your wish', desc: asked.summary, plan: p, metrics: planMetrics(p, v.preferences, this.events, now) }
    return { wish: asked, changes: unchanged ? ['No change to your rules: your usual time distribution.'] : describeWish(asked, v.preferences), option }
  }

  /** `reviewed`: the previewed plan the user accepts. If it would come out differently now, or a block to add has started, nothing is saved and the new preview is returned; so too if a block to add is not in it. */
  async applyWish(raw: Wish, blocks: Block[], reviewed: Block[]) {
    const v = this.vault.state()
    const now = new Date()
    const wish = keepToDays(sanitizeWish(raw, v.preferences, now, this.headings(v)), this.manual)
    // Its days may have passed since the preview.
    if (raw.days?.length && !wish.days) throw new Error(OUTSIDE_WINDOW)
    const fresh = this.previewWish(wish, v, now)
    const add = this.manual ? blocks.filter((b) => !wish.days || wish.days.includes(b.start.slice(0, 10))) : []
    const stamp = String(Date.now())
    const pins = focusPins(wish, v.tasks, this.busySpans(v), stamp, now.getTime())
    if (hasStarted(add, now.getTime()) || !samePins(reviewed, pins) || !fromPlan(add, fresh.option.plan.blocks, this.currentPlan().blocks) || reviewKey(fresh.option.plan.blocks, now.getTime()) !== reviewKey(reviewed, now.getTime())) return fresh
    const next = weeksWithWish(v.weeks, wish, v.preferences, stamp)
    const label = `wish: ${wish.summary || 'plan change'}`.slice(0, 80)
    this.mutate(() => {
      for (const [week, w] of Object.entries(next)) if (w !== v.weeks[week]) this.vault.setWeekPlanOverrides(week, { dayRules: w.overrides?.dayRules, grid: w.overrides?.grid }, label)
      for (const pin of pins) this.vault.pin(pin)
    })
    if (wish.days) this.replanDays(wish.days)
    else {
      if (wish.strategy) this.variant = { key: wish.strategy }
      await this.replan()
    }
    await this.mirror(pins.map((p) => p.blockId))
    if (this.manual) await this.acceptBlocks(add)
  }

  async acceptBlocks(blocks: Block[]) {
    const now = Date.now()
    const pinned = this.currentPlan().blocks.filter((b) => b.kind === 'pinned')
    const stamp = now.toString(36)
    const ids: string[] = []
    this.mutate(() => {
      blocks.forEach((b, i) => {
        if (new Date(b.end).getTime() <= now) return
        if (b.kind === 'container') {
          for (const c of b.chunks) if (c.minutes > 0) this.vault.addAssignment(b.id, b.start, c.taskId, `"${this.taskTitle(c.taskId)}" into ${b.title}`)
          return
        }
        // Nothing lands on a block made since the preview.
        if ((b.kind !== 'proposed' && b.kind !== 'topup') || pinned.some((p) => new Date(p.start) < new Date(b.end) && new Date(b.start) < new Date(p.end))) return
        const blockId = `pin:${stamp}:${i}`
        this.vault.pin({ blockId, category: b.category, title: b.title, start: b.start, end: b.end, taskIds: b.chunks.map((c) => c.taskId), ...this.ownCalendar(b) })
        ids.push(blockId)
      })
    })
    await this.mirror(ids)
  }

  /** Like Re-plan, for some days: their held time is released and their coming blocks are placed anew. */
  private replanDays(days: string[]) {
    this.lastPlan = withoutDays(this.currentPlan(), days, new Date())
    for (const h of Object.values(this.vault.state().weeks).flatMap((w) => w.overrides?.holds ?? [])) if (days.includes(h.start.slice(0, 10))) this.vault.releaseHold(h.start, h.end)
    if (!this.manual) this.kept = { days, key: this.keptKey(this.vault.state()) }
    this.push()
  }

  async removeWeekRule(week: string, ruleId: string) {
    this.forceFull = true
    this.mutate(() => this.vault.removeWeekRule(week, ruleId))
  }

  /** As applyWish, for a strategy's preview. Manual planning adds `add`, the drawn blocks, and moves nothing. */
  async applyPlanOption(key: PlanVariant, seed: number | undefined, reviewed: Block[], add: Block[] = []) {
    const fresh = await this.planOption(key, seed)
    const now = Date.now()
    if ((this.manual && (hasStarted(add, now) || !fromPlan(add, fresh.plan.blocks, this.currentPlan().blocks))) || reviewKey(fresh.plan.blocks, now) !== reviewKey(reviewed, now)) return fresh
    if (this.manual) return void (await this.acceptBlocks(add))
    this.variant = { key, seed }
    await this.replan()
  }

  private currentPlan(): Plan {
    return this.lastPlan ?? this.computePlan(this.vault.state())
  }

  /** Full re-plan on demand: everything not pinned or already started may move. */
  async replan() {
    this.forceFull = true
    this.vault.clearHolds(new Date())
    this.push()
  }

  async releaseHold(start: string, end: string) {
    this.mutate(() => this.vault.releaseHold(start, end))
  }

  // Day picks and week grids change where blocks go, so they re-plan fully (like a preference change).
  async setDayPick(week: string, ruleId: string, day: string | null) {
    this.forceFull = true
    this.mutate(() => this.vault.setDayPick(week, ruleId, day))
  }
  async setWeekGrid(week: string, grid: Parameters<Api['setWeekGrid']>[1]) {
    this.forceFull = true
    this.mutate(() => this.vault.setWeekGrid(week, grid))
  }
  async setWeekNotes(week: string, notes: string) {
    this.mutate(() => this.vault.setWeekNotes(week, notes))
  }
  async archiveDone() {
    return this.mutate(() => this.vault.archiveDone(new Date()))
  }

  async suggestEstimates(): Promise<EstimateSuggestion[]> {
    const v = this.vault.state()
    const openIds = new Set(v.tasks.filter((t) => !t.done).map((t) => t.id))
    const todo = v.tasks.filter((t) => !t.done && !t.estimateMin && !t.childIds.some((id) => openIds.has(id))).slice(0, 80)
    if (!todo.length) return []
    const label = (key: string) => v.preferences.categories.find((c) => c.key === key)?.label ?? key
    const examples = v.tasks.filter((t) => t.estimateMin).slice(0, 40)
    const prompt = [
      "Estimate how long each task below will take the user (remaining effort, in minutes). Tasks are in Portuguese or English. Use the task's area and heading as context, and calibrate against the user's own estimates when there are any.",
      'Answer with JSON only: [{"n": <task number>, "minutes": <multiple of 15, 15-480>, "why": "<at most 6 words>"}], one entry per task.',
      examples.length ? `\nThe user's own estimates:\n${examples.map((t) => `- ${t.title} [${label(t.category)} › ${t.section.join(' › ')}] = ${t.estimateMin} min`).join('\n')}` : '',
      `\nTasks to estimate:\n${todo.map((t, i) => `${i + 1}. ${t.title} [${label(t.category)} › ${t.section.join(' › ')}]${t.due ? ` due ${t.due}` : ''}`).join('\n')}`
    ].join('\n')
    const answer = await askJson<{ n: number; minutes: number; why?: string }[]>(this.settings.askEngine, prompt)
    if (!Array.isArray(answer)) throw new Error("The model's answer wasn't a list. Try again.")
    return answer
      .filter((a) => Number.isInteger(a.n) && todo[a.n - 1] && Number(a.minutes) > 0)
      .map((a) => {
        const t = todo[a.n - 1]
        return { taskId: t.id, title: t.title, section: t.section, category: t.category, minutes: Math.min(480, Math.max(15, Math.round(Number(a.minutes) / 15) * 15)), why: String(a.why ?? '').slice(0, 80) }
      })
  }

  async applyEstimates(minutesById: Record<string, number>) {
    const titles = new Map(this.vault.state().tasks.map((t) => [t.id, t.title]))
    this.mutate(() => {
      for (const [id, min] of Object.entries(minutesById)) if (titles.has(id) && min > 0) this.vault.patchTask(id, { estimateMin: min }, `estimate "${titles.get(id)}"`)
    })
  }

  async getState(): Promise<AppState> {
    this.followClock()
    const t0 = performance.now()
    const vault = this.vault.state()
    const t1 = performance.now()
    const p = this.computePlan(vault)
    const t2 = performance.now()
    const gitError = this.vault.git.lastError
    const state: AppState = {
      vault: gitError ? { ...vault, errors: [...vault.errors, `Couldn't commit to the vault's git history (will retry): ${gitError}`] } : vault,
      plan: p,
      planVariant: { ...this.variant, label: PLAN_VARIANTS.find((x) => x.key === this.variant.key)?.label ?? 'Balanced' },
      events: this.events,
      calendar: { ...this.calendar, provider: this.cal.kind, connected: this.cal.connected, configured: this.cal.configured },
      settings: { ...withoutOldGoogleKeys(this.settings), gmailClientSecret: this.settings.gmailClientSecret ? '••••••' : undefined },
      cli: this.cli,
      newTaskIds: this.newTaskIds(vault),
      feed: this.feed.feed(),
      chatRun: this.agents.chatRun,
      agents: this.agents.recent(Object.values(this.assistantRuns).flatMap((slot) => slot.runId ? [slot.runId] : [])).map((run) => run.wrapUp && run.wrapUp.scope !== this.assistantScope() ? { ...run, wrapUp: undefined, summary: undefined } : run),
      agentsSignedIn: this.agentsSignedIn(),
      gmail: { configured: this.gmailConfigured, connected: this.gmail.connected, account: this.gmail.account, fixturesAvailable: !app.isPackaged, oldSignIn: hasOldGoogleSignIn(app.getPath('userData'), this.settings) },
      assistantRuns: this.assistantRuns,
      timer: this.timer,
      home: parseHome(this.vault.read(HOME_LAYOUT_FILE)),
      setup: { check: { ...checkFramework(this.settings.vaultPath), added: this.setupAdded }, synced: Object.keys(this.synced).length > 0 }
    }
    // Speed of building the state that every change pushes; its size (an extra serialisation) is measured on every 20th build only.
    const n = ++this.stateBuilds
    metrics.event('state', { vaultMs: t1 - t0, planMs: t2 - t1, restMs: performance.now() - t2, totalMs: performance.now() - t0, tasks: vault.tasks.length, blocks: p.blocks.length, kb: n % 20 === 1 ? Math.round(JSON.stringify(state).length / 1024) : undefined })
    if (n === 1) metrics.event('startup', { phase: 'first-state', ms: Date.now() - startedAt })
    return state
  }

  /** Several changes in one tick (a mutation plus its follow-ups) become one re-plan and one broadcast. */
  push() {
    if (this.pushQueued) return
    this.pushQueued = true
    setImmediate(() => {
      this.pushQueued = false
      void this.getState().then(this.broadcast, (err) => console.error('[state]', err))
    })
  }

  private mutate<T>(fn: () => T): T {
    const out = fn()
    this.push()
    return out
  }

  private taskTitle(id: string) {
    return this.vault.state().tasks.find((t) => t.id === id)?.title ?? 'task'
  }

  // --- tasks & inbox -------------------------------------------------------
  async patchTask(taskId: string, patch: Parameters<Api['patchTask']>[1]) {
    const task = this.vault.state().tasks.find((t) => t.id === taskId)
    // Done is a check-off like any other; a canceled repeating task only loses this occurrence.
    if (patch.status === 'done') return this.completeTask(taskId)
    if (patch.status === 'canceled' && task?.repeat) return void (await this.skipOccurrence(taskId))
    const title = this.taskTitle(taskId)
    const reopens = patch.done === false || (patch.status !== undefined && patch.status !== 'canceled' && Boolean(task?.done))
    const what =
      patch.done === true ? 'complete' : reopens ? 'reopen' : patch.status === 'canceled' ? 'cancel' : patch.status === 'doing' ? 'start' : patch.title !== undefined ? 'rename' : 'update'
    const dropped = this.mutate(() => {
      this.vault.patchTask(taskId, patch, `${what} "${title}"`)
      return reopens ? this.untrackCompletion(title) : []
    })
    await this.mirrorRecord(dropped)
  }

  /**
   * Check a task off now. Unless it sits in a block running right now, a short block ending now
   * records when it was done (logged, pinned, and synced like any planner block).
   */
  async completeTask(taskId: string) {
    const task = this.vault.state().tasks.find((t) => t.id === taskId)
    if (!task) throw new Error('That task changed or was removed. Try again.')
    const now = new Date()
    if (task.perWeek) return this.logHabitSession(task, now)
    const minutes = this.vault.preferences.completedTaskMinutes
    const running = this.currentPlan().blocks.some((b) => b.chunks.some((c) => c.taskId === taskId) && new Date(b.start) <= now && now < new Date(b.end))
    const made = this.mutate(() => {
      this.vault.patchTask(taskId, { done: true }, `complete "${task.title}"`)
      this.notifications.acted(taskId)
      if (!minutes || running) return []
      const end = new Date(Math.floor(now.getTime() / 300_000) * 300_000)
      const start = localISO(new Date(end.getTime() - minutes * 60_000))
      const blockId = `done:${isoDate(now)}:${taskId}`
      const title = doneTitle(task.title)
      const taskIds = [taskId]
      const pin = { blockId, category: task.category, title, start, end: localISO(end), taskIds }
      this.vault.logBlock({ blockId, date: isoDate(now), category: task.category, title, start, plannedMin: minutes, actualMin: minutes, status: 'done', taskIds }, pin)
      return [blockId]
    })
    await this.mirrorRecord(made)
  }

  /**
   * A habit (`3x/week`) is never checked off: each check logs one session and the line stays open.
   * Inside a block running now, that block is logged; otherwise a block of the session's length ending now.
   */
  private async logHabitSession(task: Task, now: Date) {
    const block = this.currentPlan().blocks.find((b) => b.chunks.some((c) => c.taskId === task.id) && new Date(b.start) <= now && now < new Date(b.end))
    const made = this.mutate(() => {
      if (block) {
        const planned = Math.round((new Date(block.end).getTime() - new Date(block.start).getTime()) / 60_000)
        const elapsed = Math.min(planned, Math.max(5, Math.round((now.getTime() - new Date(block.start).getTime()) / 300_000) * 5))
        const taskIds = block.chunks.map((c) => c.taskId)
        const entry = { blockId: block.id, date: block.start.slice(0, 10), category: block.category, title: block.title, start: block.start, plannedMin: planned, actualMin: elapsed, status: 'done' as const, taskIds }
        this.vault.logBlock(entry, { blockId: block.id, category: block.category, title: block.title, start: block.start, end: block.end, taskIds })
        return []
      }
      const minutes = task.estimateMin ?? this.vault.preferences.categories.find((c) => c.key === task.category)?.defaultEstimateMinutes ?? 30
      const end = new Date(Math.floor(now.getTime() / 300_000) * 300_000)
      const start = localISO(new Date(end.getTime() - minutes * 60_000))
      const blockId = `done:${isoDate(now)}:${task.id}:${end.getTime()}`
      const title = doneTitle(task.title)
      const pin = { blockId, category: task.category, title, start, end: localISO(end), taskIds: [task.id] }
      this.vault.logBlock({ blockId, date: isoDate(now), category: task.category, title, start, plannedMin: minutes, actualMin: minutes, status: 'done', taskIds: [task.id] }, pin)
      return [blockId]
    })
    await this.mirrorRecord(made)
  }

  /**
   * Skip one occurrence of a repeating task. The line stays and keeps its `repeat:` rule; only
   * `due:` moves to the next occurrence, so the series survives. Nothing is marked done, so a
   * skipped occurrence never counts as completed work.
   */
  async skipOccurrence(taskId: string) {
    const task = this.vault.state().tasks.find((t) => t.id === taskId)
    if (!task) throw new Error('That task changed or was removed. Try again.')
    if (!task.repeat) throw new Error('That task does not repeat, so there is no occurrence to skip.')
    const next = nextOccurrence(task.repeat, task.due, new Date())
    if (!next) throw new Error(`Can't read the repeat rule "${task.repeat}".`)
    this.mutate(() => this.vault.patchTask(taskId, { due: next, postponed: null }, `skip one "${task.title}"`))
    return next
  }

  /** Postpone every open task in a block (null: stop postponing them). */
  async postponeBlock(blockId: string, until: string | null) {
    const b = this.blockById(blockId)
    const open = new Set(this.vault.state().tasks.filter((t) => !t.done).map((t) => t.id))
    const ids = b.chunks.map((c) => c.taskId).filter((id) => open.has(id))
    if (!ids.length) throw new Error('No open tasks in this block.')
    this.mutate(() => {
      for (const id of ids) this.vault.patchTask(id, { postponed: until }, `${until ? `postpone to ${until}` : 'stop postponing'} "${this.taskTitle(id)}"`)
    })
  }

  /** Reopening a task drops today's check-off block for it. Returns the blocks dropped. */
  private untrackCompletion(title: string): string[] {
    const today = isoDate(new Date())
    const week = this.vault.state().weeks[isoWeek(new Date())]
    const dropped = (week?.pins ?? []).filter((p) => p.blockId.startsWith(`done:${today}:`) && p.title === doneTitle(title))
    for (const p of dropped) {
      this.vault.unpin(p.blockId)
      this.vault.unlog(p.blockId, p.start)
    }
    return dropped.map((p) => p.blockId)
  }
  async addTask(section: string[], body: string) {
    this.mutate(() => this.vault.addTask(section, body))
  }
  async indentTask(taskId: string, dir: 'in' | 'out') {
    const title = this.taskTitle(taskId)
    this.mutate(() => this.vault.indentTask(taskId, dir, title))
  }
  async reorderTask(taskId: string, targetId: string, position: 'before' | 'after') {
    const title = this.taskTitle(taskId)
    this.mutate(() => this.vault.reorderTask(taskId, targetId, position, title))
  }
  async addSubtask(parentId: string, body: string) {
    const title = this.taskTitle(parentId)
    this.mutate(() => this.vault.addSubtask(parentId, body, title))
  }
  async deleteTask(taskId: string) {
    const title = this.taskTitle(taskId)
    this.mutate(() => this.vault.deleteTask(taskId, title))
  }
  async addInbox(text: string) {
    // Quick capture works while Update context runs; the line is written once it's done.
    await this.context.running
    this.mutate(() => this.vault.addInbox(text))
  }
  async inboxToTask(itemId: string, text: string, section: string[]) {
    this.mutate(() => this.vault.inboxToTask(itemId, text, section))
  }
  async removeInbox(itemId: string) {
    this.mutate(() => this.vault.removeInbox(itemId))
  }

  // --- feed & outside tools ------------------------------------------------
  async feedAccept(id: string, text: string, section: string[]) {
    await this.feed.accept(id, text, section)
  }
  async feedDismiss(id: string) {
    this.feed.dismiss(id)
  }
  async feedResult(path: string, status: ResultStatus) {
    await this.feed.setResult(path, status)
    if (status === 'done') this.notifications.acted(path)
  }
  async feedAddSuggested(path: string, task: string, section: string[]) {
    await this.feed.addSuggested(path, task, section)
    this.notifications.acted(path)
  }
  /** Dev only: a made-up mailbox for the first agent runs, copied from the test samples once. */
  private seedMailFixtures() {
    const dir = join(app.getPath('userData'), 'mail-fixtures')
    const from = join(app.getAppPath(), 'tests/sample/mail')
    if (app.isPackaged || existsSync(dir) || !existsSync(from)) return
    mkdirSync(dir, { recursive: true })
    for (const f of readdirSync(from)) if (f.endsWith('.json')) copyFileSync(join(from, f), join(dir, f))
  }
  async askAssistant(conversation: string) {
    if (typeof conversation !== 'string' || !conversation.trim() || conversation.length > 24_000) throw new Error('The conversation is too long or empty.')
    return this.agents.start('chat', undefined, conversation)
  }
  async runAgent(roleId: string) {
    return this.agents.start(roleId)
  }
  private startedAt = Date.now()
  private scheduleTimer: NodeJS.Timeout | null = null
  private assistantRuns: Partial<Record<AssistantSlot, SlotRun>> = {}

  private assistantScope() {
    return createHash('sha256').update(this.vault.root).digest('hex')
  }

  private scheduleTick() {
    const file = join(app.getPath('userData'), 'assistant-schedule.json')
    try {
      const now = Date.now()
      const date = new Date(now)
      const day = notificationDay(date)
      const deadline = this.settings.notifications && this.deadlineDay !== day && this.vault.state().tasks.find((task) => {
        if (task.done || task.status === 'canceled' || !task.due || task.dueFromParent) return false
        const remaining = dueEndMs(task) - now
        return remaining > 0 && remaining <= 24 * 60 * 60_000
      })
      if (this.notifications.check('deadlines', date, deadline ? deadline.id : undefined)) this.deadlineDay = day
      let last = this.startedAt
      try {
        const saved = JSON.parse(readFileSync(file, 'utf8')) as { last: number; runs: Partial<Record<AssistantSlot, SlotRun>> }
        if (Number.isFinite(saved.last)) last = saved.last
        if (saved.runs && typeof saved.runs === 'object') {
          for (const slot of ['morning', 'afternoon', 'evening'] as const) {
            const run = saved.runs[slot]
            if (run && typeof run.at === 'number' && (run.runId === undefined || typeof run.runId === 'string') &&
                (run.note === undefined || typeof run.note === 'string')) this.assistantRuns[slot] = run
          }
        }
      } catch { /* first start */ }
      if (now <= last) return
      const changes = assistantTick(assistantSettings(this.settings.assistantSchedule), last, now, this.startedAt)
      const selected = changes.find((slot) => slot.due)
      for (const slot of changes) {
        this.assistantRuns[slot.id] = { at: slot.at, note: slot.note ?? (slot === selected ? 'Interrupted before the run was recorded.' : 'Skipped: another slot was due.') }
      }
      const save = () => {
        writeFileSync(`${file}.tmp`, JSON.stringify({ last: now, runs: this.assistantRuns }), { mode: 0o600 })
        renameSync(`${file}.tmp`, file)
      }
      // Checkpoint before launching, so a crash cannot replay a slot.
      save()
      if (selected) {
        try {
          const runId = this.agents.start('assistant', { slot: selected.id, scope: this.assistantScope() })
          this.assistantRuns[selected.id] = { at: selected.at, runId }
        } catch (err) {
          this.assistantRuns[selected.id] = { at: selected.at, note: `Skipped: ${(err as Error).message}` }
        }
        save()
      }
      if (changes.length) this.push()
    } catch (err) {
      console.error('[assistant schedule]', (err as Error).message)
    }
  }

  async dismissAssistantWrapUp(runId: string) {
    const run = this.agents.recent([runId]).find((candidate) => candidate.id === runId)
    if (run?.wrapUp?.scope === this.assistantScope()) this.agents.clearWrapUp(runId)
  }

  async saveAssistantWrapUp(runId: string) {
    const run = this.agents.recent([runId]).find((candidate) => candidate.id === runId)
    if (!run?.wrapUp || run.wrapUp.scope !== this.assistantScope()) throw new Error('That wrap-up is unavailable in this vault.')
    await this.feed.call('post_result', {
      source: 'ai-center/assistant', title: 'Evening wrap-up', summary: run.wrapUp.text, ref: run.id
    }, new Date(run.startedAt))
    this.agents.clearWrapUp(run.id)
  }

  async connectGmail() {
    if (this.cal === this.google && this.writing) throw new Error('Wait for calendar changes to finish before reconnecting Google.')
    this.gmail = await this.executor.call('connect', this.settings.gmailClientId, this.settings.gmailClientSecret)
    if (this.cal === this.google) {
      this.clearCalendar()
      await this.refreshCalendar()
    }
    this.push()
  }

  async disconnectGmail() {
    if (this.cal === this.google && this.writing) throw new Error('Wait for calendar changes to finish before disconnecting Google.')
    this.gmail = await this.executor.call('disconnect')
    if (this.cal === this.google) this.clearCalendar()
    this.push()
  }

  /** Removes the separate Calendar sign-in of earlier versions, once Google has answered over the shared one. */
  async cleanupOldGoogle() {
    try {
      await this.executor.call('calendars')
    } catch (err) {
      throw new Error(`Nothing was deleted: the Google connection did not answer. ${(err as Error).message}`)
    }
    removeOldGoogleToken(app.getPath('userData'))
    this.settings = withoutOldGoogleKeys(this.settings)
    saveSettings(this.settings)
    this.push()
  }

  async addRating(rating: Rating) {
    this.mutate(() => this.vault.addRating(rating))
  }

  private signedInAt = 0
  private signedInNow = false
  private agentsSignedIn() {
    if (Date.now() - this.signedInAt > 3000) {
      this.signedInNow = isSignedIn(this.agents.claudeDir)
      this.signedInAt = Date.now()
    }
    return this.signedInNow
  }
  async signInAgents() {
    ensureAgentClaudeDir(this.agents.claudeDir)
    const binary = await resolveBinary('claude')
    execFile('/usr/bin/osascript', terminalArgs(signInCommand(this.agents.claudeDir, binary)), (err) => err && console.error('[agents] opening Terminal:', err.message))
  }
  async cancelAgent(runId: string) {
    this.agents.cancel(runId)
  }
  async connectInfo() {
    return connectInfo(process.execPath, join(app.getAppPath(), 'out/main/mcp-server.js'), app.getPath('userData'))
  }
  async installSkill(dir: string) {
    installSkill(dir)
  }

  // --- time zones ----------------------------------------------------------
  async convertTimes(history: ZoneHistory) {
    await this.context.running
    // Pins move, so blocks kept from the last plan are no longer where they belong.
    this.forceFull = true
    this.lastPlan = null
    return this.mutate(() => this.vault.convertTimes(history))
  }

  // --- plan ----------------------------------------------------------------
  async pin(p: Parameters<Api['pin']>[0]) {
    this.mutate(() => this.vault.pin(p))
    await this.mirror([p.blockId])
  }
  async unpin(blockId: string) {
    this.mutate(() => this.vault.unpin(blockId))
    await this.mirror([blockId])
  }
  async logBlock(entry: Parameters<Api['logBlock']>[0], p?: Parameters<Api['logBlock']>[1]) {
    this.mutate(() => this.vault.logBlock(entry, p))
  }
  async unlog(blockId: string, start: string) {
    this.mutate(() => this.vault.unlog(blockId, start))
  }

  async openHomeLayout() {
    if (this.vault.read(HOME_LAYOUT_FILE) === null) this.mutate(() => this.vault.writeFramework([{ path: HOME_LAYOUT_FILE, text: HOME_LAYOUT_TEXT }], 'add the Home layout'))
    return HOME_LAYOUT_FILE
  }

  // --- recorded time -------------------------------------------------------
  private timerFile = () => join(app.getPath('userData'), 'timer.json')
  private timer: Timer | null = null

  private loadTimer() {
    try {
      const t = JSON.parse(readFileSync(this.timerFile(), 'utf8')) as Timer
      if (!Number.isNaN(Date.parse(t.startedAt))) this.timer = t
    } catch {
      /* no timer running */
    }
  }

  private setTimer(t: Timer | null) {
    writeFileSync(this.timerFile(), JSON.stringify(t))
    this.timer = t
    this.push()
  }

  async timerStart(init: Parameters<Api['timerStart']>[0] = {}) {
    if (this.timer) throw new Error('A timer is already running.')
    this.setTimer({ startedAt: new Date().toISOString(), category: init.category ?? NO_AREA, title: init.title ?? '', taskIds: init.taskIds ?? [] })
  }

  async timerStop(record: TimeRecord) {
    if (!this.timer) throw new Error('No timer is running.')
    this.writeRecord(`${RECORDED_PREFIX}timer:${Date.parse(this.timer.startedAt)}`, record)
    this.setTimer(null)
  }

  async timerCancel() {
    this.setTimer(null)
  }

  async recordTime(record: TimeRecord) {
    this.writeRecord(`${RECORDED_PREFIX}${Date.now().toString(36)}`, record)
  }

  async planWrapUp(text: string) {
    if (!text.trim()) throw new Error('Say what you did first.')
    const v = this.vault.state()
    const now = new Date()
    const today = isoDate(now)
    const logged = Object.values(v.weeks)
      .flatMap((w) => w.log)
      .filter((l) => l.start.slice(0, 10) === today && l.status !== 'skipped' && l.actualMin > 0)
      .map((l) => ({ title: l.title, start: l.start, end: localISO(new Date(new Date(l.start).getTime() + l.actualMin * 60_000)) }))
    const done = new Set(Object.values(v.weeks).flatMap((w) => w.log.map((l) => l.blockId)))
    const blocks = this.currentPlan().blocks.filter((b) => b.start.slice(0, 10) === today && b.kind !== 'break' && !done.has(b.id))
    const hidden = new Set(this.settings.hiddenCalendars ?? [])
    const events = this.events.filter((e) => !e.allDay && !e.plannerBlockId && !hidden.has(e.calendarName) && e.start.slice(0, 10) === today)
    // Today's tasks first, so the cap never cuts the ones most likely meant.
    const todays = new Set(blocks.flatMap((b) => b.chunks.map((c) => c.taskId)))
    const tasks = v.tasks.filter((t) => !t.done).sort((a, b) => Number(todays.has(b.id)) - Number(todays.has(a.id))).slice(0, 120)
    const prompt = wrapPrompt(text.trim(), v.preferences, now, { planned: [...blocks, ...events], logged }, tasks)
    return sanitizeWrap(await askJson<unknown>(this.settings.askEngine, prompt), v.preferences, now, logged, tasks)
  }

  async applyWrapUp(entries: Parameters<Api['applyWrapUp']>[0]) {
    const stamp = Date.now().toString(36)
    const done = new Set<string>()
    entries.forEach(({ markDone, start, end, category, title, taskIds }, i) => {
      this.writeRecord(`${RECORDED_PREFIX}wrap:${stamp}:${i}`, { start, end, category, title, taskIds })
      if (markDone && taskIds[0]) done.add(taskIds[0])
    })
    // The entry is the record of the work, so no extra check-off block. A habit's line always stays open.
    this.mutate(() => {
      for (const id of done) {
        const t = this.vault.state().tasks.find((x) => x.id === id)
        if (t && !t.done && !t.perWeek) this.vault.patchTask(id, { done: true }, `complete "${t.title}"`)
      }
    })
  }

  private writeRecord(blockId: string, r: TimeRecord) {
    if (new Date(r.end).getTime() > Date.now() + 60_000) throw new Error('Time can only be logged once it has passed.')
    const v = this.vault.state()
    const tasks = r.taskIds.flatMap((id) => v.tasks.find((t) => t.id === id) ?? [])
    const area = v.preferences.categories.find((c) => c.key === r.category)
    const title = r.title.trim() || tasks[0]?.title.replace(/\*\*|`/g, '') || area?.label || 'Time'
    const { entry, pin } = recordLog(blockId, { ...r, category: area?.key ?? NO_AREA, title, taskIds: tasks.map((t) => t.id) })
    this.mutate(() => this.vault.logBlock(entry, pin))
  }

  // --- brief ---------------------------------------------------------------
  async getBrief(date: string) {
    return this.vault.brief(date)
  }

  // --- docs ----------------------------------------------------------------
  async dashboards() {
    // Asks which app handles the link scheme; nothing is opened.
    return { ...this.vault.dashboards(), upComputer: !!app.getApplicationNameForProtocol(`${UPCOMPUTER_SCHEME}://`) }
  }
  async projectHistory(project: string) {
    return this.vault.projectHistory(project)
  }
  async setProjectDeadline(project: string, day: string | null) {
    this.mutate(() => this.vault.setProjectDeadline(project, day))
  }
  async openUpComputer() {
    // The app by its bundle id, with nothing handed to it.
    await new Promise<void>((resolve, reject) => execFile('/usr/bin/open', ['-b', UPCOMPUTER_BUNDLE], (err) => (err ? reject(new Error("Couldn't open Up.computer.")) : resolve())))
  }

  async listDocs() {
    return this.vault.listDocs()
  }
  async readDoc(path: string) {
    return this.vault.readDoc(path)
  }
  async writeDoc(path: string, content: string, baseHash: string) {
    return this.mutate(() => this.vault.writeDoc(path, content, baseHash))
  }

  // --- settings ------------------------------------------------------------
  async savePreferences(prefs: Parameters<Api['savePreferences']>[0]) {
    this.mutate(() => this.vault.savePreferences(prefs))
  }

  async saveSettings(patch: Partial<Settings>) {
    const next = { ...this.settings, ...patch }
    if (!app.isPackaged) next.vaultPath = this.settings.vaultPath
    const vaultChanged = next.vaultPath !== this.settings.vaultPath
    const providerChanged = next.calendarProvider !== this.settings.calendarProvider
    if (providerChanged && this.writing) throw new Error('Wait for calendar changes to finish before switching providers.')
    if (providerChanged) this.saveSyncState(true)
    if (patch.gmailClientSecret === '••••••') next.gmailClientSecret = this.settings.gmailClientSecret
    next.appearance = appearanceOf(next.appearance)
    const oauthChanged = next.gmailClientId !== this.settings.gmailClientId || next.gmailClientSecret !== this.settings.gmailClientSecret
    saveSettings(next)
    this.settings = next
    nativeTheme.themeSource = next.appearance
    if (oauthChanged) void this.executor.call('configure', next.gmailClientId, next.gmailClientSecret).catch(() => {})
    if ('trips' in patch) {
      setTrips(next.trips)
      // Events outside the old fetch are read again too.
      if (this.followClock()) void this.refreshCalendar()
    }
    // Deadlines moved, or planning changed hands: the plan is built again.
    if ('deadlineZone' in patch || 'planning' in patch) this.forceFull = true
    if (vaultChanged) {
      this.lastPlan = null
      this.openVault(true)
    }
    if (providerChanged) {
      this.loadSyncState()
      this.clearCalendar()
      void this.refreshCalendar()
    }
    this.push()
  }

  async chooseVault() {
    const res = await dialog.showOpenDialog({ properties: ['openDirectory'], defaultPath: this.settings.vaultPath })
    return res.canceled ? null : res.filePaths[0]
  }

  async revealVault(path?: string) {
    if (path) shell.showItemInFolder(`${this.settings.vaultPath}/${path}`)
    else void shell.openPath(this.settings.vaultPath)
  }

  // --- calendar ------------------------------------------------------------
  async connectCalendar() {
    if (this.cal === this.google) await this.connectGmail()
    else {
      await this.cal.connect()
      await this.refreshCalendar()
    }
    // Signing in starts with the calendars ticked as they are there; the sidebar changes it from then on.
    const unticked = this.calendar.calendars.filter((c) => c.unticked).map((c) => c.name)
    if (unticked.length) await this.saveSettings({ hiddenCalendars: [...new Set([...(this.settings.hiddenCalendars ?? []), ...unticked])] })
  }

  async disconnectCalendar() {
    if (this.cal === this.google) return this.disconnectGmail()
    await this.cal.disconnect()
    this.clearCalendar()
    this.push()
  }

  private clearCalendar() {
    this.calendarGeneration++
    this.events = []
    this.unconfirmed.clear()
    this.calendar = { provider: this.cal.kind, connected: false, configured: this.cal.configured, calendars: [] }
  }

  /**
   * macOS changed zone while the app was open, a trip was edited, or its date arrived: what's held in
   * memory is rewritten for the new clock, before anything compares it with the calendar.
   */
  private followClock(): boolean {
    const zone = systemZone()
    if (!fixedZone && zone && zone !== currentZone()) process.env.TZ = zone
    const from = this.clock
    this.clock = clockNow()
    if (sameClock(from, this.clock)) return false
    if (this.lastPlan) this.lastPlan = { ...this.lastPlan, blocks: this.lastPlan.blocks.map((b) => moveClock(b, from)) }
    this.synced = Object.fromEntries(Object.entries(this.synced).map(([id, x]) => [id, moveClock(x, from)]))
    this.events = this.events.map((e) => (e.allDay ? e : moveClock(e, from)))
    this.forceFull = true
    this.saveSyncState()
    return true
  }

  /** The window events are always read for: last week to a week past the planning horizon. */
  private eventWindow() {
    return { from: addDays(weekStart(new Date()), -7), to: addDays(startOfDay(new Date()), this.vault.preferences.horizonDays + 7) }
  }

  async viewRange(first: string, last: string) {
    const from = parseDate(first)
    const to = addDays(parseDate(last), 1)
    const usual = this.eventWindow()
    const next = from >= usual.from && to <= usual.to ? null : { from, to }
    if (next?.from.getTime() === this.viewed?.from.getTime() && next?.to.getTime() === this.viewed?.to.getTime()) return
    this.viewed = next
    if (next) await this.refreshCalendar()
  }

  /** `only`: re-read just these calendars (after a write there). */
  async refreshCalendar(only?: ReadonlySet<string>): Promise<void> {
    if (this.followClock()) this.push()
    const provider = this.cal
    const generation = this.calendarGeneration
    if (provider === this.mac && !provider.connected) await this.mac.check().catch(() => {})
    if (!provider.connected) return
    try {
      const writes = this.writes
      const seq = ++this.refreshSeq
      const calendars = only ? this.calendar.calendars.filter((c) => only.has(c.id)) : await provider.calendars()
      if (only && !calendars.length) return
      const { from, to } = this.eventWindow()
      const events = await metrics.time('calendar', () => provider.events(calendars, from, to), { provider: provider.kind, calendars: calendars.length })
      // The dates on screen, when they reach outside that window.
      if (this.viewed) {
        const seen = new Set(events.map((e) => `${e.calendarId}:${e.id}`))
        events.push(...(await provider.events(calendars, this.viewed.from, this.viewed.to)).filter((e) => !seen.has(`${e.calendarId}:${e.id}`)))
      }
      // Calendars answer in UTC or their own zone; inside the app a time is the wall clock of its date.
      // All-day events are dates: a trip must not move them.
      const read = (e: CalEvent) => (e.allDay ? { ...e, start: localISOIfZoned(e.start), end: localISOIfZoned(e.end) } : { ...e, start: toWall(e.start), end: toWall(e.end) })
      if (generation !== this.calendarGeneration || !provider.connected) return
      // Events read while the app was writing may lack what it just wrote (and reads don't wait for writes):
      // showing them would undo the change on screen, so read again once the writes are done.
      if (this.writing || writes !== this.writes) {
        await this.writeQueue
        return this.refreshCalendar(only)
      }
      // A full read started later has already answered.
      if (seq < this.appliedFull) return
      const fresh = events.map(read)
      this.events = only ? [...this.events.filter((e) => !only.has(e.calendarId)), ...fresh] : fresh
      if (!this.context.running) this.adoptCalendarEdits(from, to, calendars.map((c) => c.id))
      if (!only) {
        this.appliedFull = seq
        this.calendar = { provider: provider.kind, connected: true, configured: true, calendars, lastRefresh: new Date().toISOString() }
      }
    } catch (err) {
      if (generation !== this.calendarGeneration) return
      this.calendar = { ...this.calendar, error: String((err as Error).message ?? err) }
    }
    this.push()
    if (!only) void this.pullRemote().then((changed) => { if (changed) void this.refreshCalendar() })
  }

  /**
   * macOS Calendar only holds what CalendarAgent last fetched, and it may not fetch until Calendar.app opens.
   * Nudge it so edits made on the web show up; the refresh above then reads them. At most every 30 s;
   * callers that need fresh data (Sync) await a pull already in flight.
   */
  private pullRemote(): Promise<boolean> {
    if (this.cal !== this.mac || !this.mac.connected) return Promise.resolve(false)
    if (this.pulling) return this.pulling
    if (Date.now() - this.lastPull < 30_000) return Promise.resolve(false)
    this.lastPull = Date.now()
    this.pulling = this.mac.pull().catch(() => false).finally(() => (this.pulling = null))
    return this.pulling
  }

  async syncPreview(day?: string) {
    await this.pullRemote()
    await this.refreshCalendar()
    const v = this.vault.state()
    const diff = buildSyncDiff(this.currentPlan().blocks.filter((b) => !this.otherProviderBlocks.has(b.id)), this.events.filter((e) => !e.plannerBlockId || !this.otherProviderBlocks.has(e.plannerBlockId)), this.calendar.calendars, v.preferences, v.tasks, new Date(), day)
    this.syncApproval = { generation: this.calendarGeneration, ops: new Set(diff.ops.map((op) => JSON.stringify(op))) }
    return diff
  }

  async syncApply(ops: SyncOp[]) {
    // The preview's times belong to the clock it was built in.
    const preview = this.syncApproval
    this.syncApproval = undefined
    if (preview?.generation !== this.calendarGeneration || !ops.every((op) => preview.ops.delete(JSON.stringify(op))) || this.followClock()) {
      this.push()
      return { done: 0, failed: ['The calendar connection or time zone changed since this preview. Preview again.'] }
    }
    const result = await this.queueWrite(() => this.writeOps(ops))
    await this.refreshCalendar()
    return result
  }

  /** Calendar writes go one at a time, so two quick edits of a block can't both create its event. */
  private queueWrite<T>(fn: () => Promise<T>): Promise<T> {
    this.writing++
    const run = this.writeQueue.then(fn).finally(() => {
      this.writing--
      this.writes++
    })
    this.writeQueue = run.catch(() => {})
    return run
  }

  /** Applies planner-tagged changes and remembers what is now in the calendar. */
  private async writeOps(ops: SyncOp[]) {
    const failed: string[] = []
    let done = 0
    for (const op of ops) {
      try {
        if (op.op === 'delete') {
          await this.showWhile(op.eventId!, op.calendarId!, null, () => this.cal.remove(op.calendarId!, op.eventId!))
          delete this.synced[op.blockId]
        } else {
          const ev = { title: op.title, start: toUtc(op.start), end: toUtc(op.end), description: op.description }
          let eventId = op.eventId
          if (op.op === 'create') {
            eventId = await this.cal.insert(op.calendarId!, op.blockId, ev)
            if (eventId) this.showNew({ id: eventId, calendarId: op.calendarId!, title: op.title, start: op.start, end: op.end, description: op.description, plannerBlockId: op.blockId })
          } else await this.showWhile(op.eventId!, op.calendarId!, { title: op.title, start: op.start, end: op.end, description: op.description }, () => this.cal.patch(op.calendarId!, op.eventId!, ev, op.blockId))
          this.synced[op.blockId] = { eventId, calendarId: op.calendarId!, start: op.start, end: op.end }
        }
        done++
      } catch (err) {
        failed.push(`${op.op} "${op.title}": ${(err as Error).message}`)
      }
    }
    this.saveSyncState()
    return { done, failed }
  }

  /**
   * Manual planning: blocks the user just made, moved or removed by hand go to the calendar at once,
   * each touching only its own planner event. Auto planning leaves this to Sync.
   */
  private async mirror(blockIds: string[]) {
    if (!this.manual || !blockIds.length || !this.cal.connected) return
    const problems: string[] = []
    const touched = new Set<string>()
    await this.queueWrite(async () => {
      for (const id of blockIds) {
        if (this.otherProviderBlocks.has(id)) continue
        const v = this.vault.state()
        const known = this.synced[id]
        const seen = this.events.find((e) => e.plannerBlockId === id)
        const existing = known?.eventId ? { eventId: known.eventId, calendarId: known.calendarId } : seen && { eventId: seen.id, calendarId: seen.calendarId }
        const { ops, problem } = blockOps(id, this.computePlan(v).blocks.find((b) => b.id === id), existing, this.calendar.calendars, v.preferences, v.tasks)
        if (problem) problems.push(problem)
        for (const op of ops) if (op.calendarId) touched.add(op.calendarId)
        problems.push(...(await this.writeOps(ops)).failed)
      }
    })
    if (touched.size) void this.refreshCalendar(touched)
    if (problems.length) throw new Error(`Saved here, but not written to your calendar: ${problems.join(' ')}`)
  }

  /** The record of a check-off is kept in the calendar when it can be; the task is done either way. */
  private async mirrorRecord(blockIds: string[]) {
    await this.mirror(blockIds).catch((err) => console.error('[calendar]', err))
  }

  async track(kind: string, name: string) {
    metrics.event('ui', { kind: String(kind).slice(0, 30), name: String(name).slice(0, 40) })
  }

  // --- context updates -----------------------------------------------------
  async contextUpdate(instruction: string): Promise<ContextResult> {
    try {
      return await this.context.update(instruction)
    } finally {
      this.push()
    }
  }
  async contextCancel() {
    this.context.cancel()
  }
  async contextKeep() {
    await this.context.keep()
    this.push()
  }
  async contextUndo(): Promise<string[]> {
    const skipped = this.context.undo()
    this.push()
    return skipped
  }

  // --- housekeeping -----------------------------------------------------------
  private held: Held[] = []
  private cleanupRoots = () => ({ vault: this.settings.vaultPath, data: app.getPath('userData') })

  async cleanupPreview(): Promise<CleanupPreview> {
    return { files: scanCleanup(this.cleanupRoots(), isoDate(new Date()), retentionOf(this.settings.retention)), undoable: this.held.length }
  }

  /** Vault files git tracked when they were deleted: the same ones are committed back by Undo. */
  private heldTracked: string[] = []

  /** One vault commit for what a cleanup or its Undo changed in the vault (only when auto-commit is on). */
  private async commitCleanup(paths: string[], subject: string) {
    if (!this.settings.autoCommit || !paths.length) return
    try {
      await this.vault.git.commitNow(paths, subject, paths.map((f) => `- ${f}`).join('\n'))
    } catch (err) {
      this.vault.git.lastError = String((err as { stderr?: string }).stderr ?? err).trim().split('\n')[0].slice(0, 200)
    }
  }

  async cleanupRun(keys: string[]): Promise<number> {
    if (this.context.running) throw new Error('A context update is running. Try again when it is finished.')
    // Only what is stale right now and was previewed: a key the scan no longer lists is ignored.
    const want = new Set(keys)
    const files = (await this.cleanupPreview()).files.filter((f) => want.has(cleanupKey(f)))
    const tracked = await this.vault.git.tracked(files.filter((f) => f.where === 'vault').map((f) => f.path))
    this.held = applyCleanup(this.cleanupRoots(), files)
    this.heldTracked = tracked.filter((p) => this.held.some((h) => h.path === p))
    await this.commitCleanup(this.heldTracked, `planner: clean up ${this.held.length} old file${this.held.length === 1 ? '' : 's'}`)
    this.push()
    return this.held.length
  }

  async cleanupUndo(): Promise<number> {
    const back = undoCleanup(this.cleanupRoots(), this.held)
    const paths = this.heldTracked.filter((p) => back.some((h) => h.path === p))
    this.held = []
    this.heldTracked = []
    await this.commitCleanup(paths, `planner: restore ${back.length} file${back.length === 1 ? '' : 's'} from the last clean up`)
    this.push()
    return back.length
  }

  // --- calendar display & availability ----------------------------------------
  async setCalendarVisible(calendarName: string, visible: boolean): Promise<void> {
    const hidden = (this.settings.hiddenCalendars ?? []).filter((n) => n !== calendarName)
    if (!visible) hidden.push(calendarName)
    await this.saveSettings({ hiddenCalendars: hidden })
  }
  /** Busy = the planner works around the calendar's events; free = they're in ignoreCalendars. Prefs change → full re-plan. */
  async setCalendarBusy(calendarName: string, busy: boolean): Promise<void> {
    const prefs = this.vault.state().preferences
    const ignoreCalendars = prefs.ignoreCalendars.filter((n) => n !== calendarName)
    if (!busy) ignoreCalendars.push(calendarName)
    this.mutate(() => this.vault.savePreferences({ ...prefs, ignoreCalendars }))
  }
  /** Checks for a hand edit of a calendar event; the edit itself goes through the provider's user* methods only. */
  private editableEvent(calendarId: string, eventId: string): CalEvent {
    const ev = this.events.find((e) => e.calendarId === calendarId && e.id === eventId)
    if (!ev) throw new Error('That event changed in your calendar. Refresh and try again.')
    if (ev.plannerBlockId || ev.calendarBundleEvent) throw new Error('Planner events are changed through their block.')
    const prefs = this.vault.preferences
    if (prefs.protectedCalendars.some((p) => ev.calendarName.toLowerCase().startsWith(p.toLowerCase()))) throw new Error(`"${ev.calendarName}" is protected; the app never changes it.`)
    if (this.calendar.calendars.find((c) => c.id === calendarId)?.writable === false) throw new Error(`"${ev.calendarName}" is read-only.`)
    return ev
  }
  /**
   * A change shown before the calendar has confirmed it, so the screen follows the hand. What shows is always
   * the last confirmed event with the changes still under way on top, so failed writes leave no copy behind.
   */
  private async showWhile<T>(eventId: string, calendarId: string, change: Partial<CalEvent> | null, write: () => Promise<T>): Promise<T> {
    const key = `${calendarId}:${eventId}`
    let entry = this.unconfirmed.get(key)
    if (!entry) {
      const confirmed = this.events.find((e) => e.calendarId === calendarId && e.id === eventId)
      if (!confirmed) return write()
      this.unconfirmed.set(key, (entry = { confirmed, shownId: eventId, changes: [] }))
    }
    const generation = this.calendarGeneration
    const show = () => {
      const { confirmed, changes, shownId } = entry
      const event = changes.reduce<CalEvent | undefined>((e, c) => (e && c.change ? { ...e, ...c.change } : undefined), confirmed)
      this.events = this.events.filter((e) => e.calendarId !== calendarId || (e.id !== shownId && e.id !== event?.id))
      if (event) this.events.push(event)
      entry.shownId = event?.id ?? shownId
      this.push()
    }
    const edit = { change }
    entry.changes.push(edit)
    show()
    try {
      const result = await write()
      // A macOS id carries the start time, so a move changes it.
      entry.confirmed = entry.confirmed && change ? { ...entry.confirmed, ...change, ...(typeof result === 'string' ? { id: result } : {}) } : undefined
      return result
    } finally {
      entry.changes.splice(entry.changes.indexOf(edit), 1)
      if (!entry.changes.length && this.unconfirmed.get(key) === entry) this.unconfirmed.delete(key)
      if (generation === this.calendarGeneration) show()
    }
  }

  private showNew(event: Omit<CalEvent, 'calendarName' | 'allDay'> & { allDay?: boolean }) {
    const calendarName = this.calendar.calendars.find((c) => c.id === event.calendarId)?.name ?? ''
    this.events = [...this.events.filter((e) => e.calendarId !== event.calendarId || e.id !== event.id), { allDay: false, ...event, calendarName }]
    this.push()
  }

  async createEvent(event: NewEvent) {
    if (!this.cal.connected) throw new Error('Connect your calendar in Settings first.')
    const problem = newEventProblem(event, this.calendar.calendars, this.vault.preferences)
    if (problem) throw new Error(problem)
    // All-day events are dates: no zone applies.
    const at = (s: string) => (event.allDay ? s : toUtc(s))
    const title = event.title.trim()
    const description = event.description?.trim() || undefined
    const generation = this.calendarGeneration
    await this.queueWrite(async () => {
      const id = await this.cal.userInsert(event.calendarId, { title, start: at(event.start), end: at(event.end), description, allDay: event.allDay, repeat: event.repeat })
      // A series is shown from the calendar: its id stands for every occurrence, and editing that would change them all.
      if (!id || event.repeat || generation !== this.calendarGeneration) return
      const time = (s: string) => (event.allDay ? `${s.slice(0, 10)}T00:00:00` : s)
      this.showNew({ id, calendarId: event.calendarId, title, start: time(event.start), end: time(event.end), allDay: event.allDay, description })
    })
    const read = this.refreshCalendar(new Set([event.calendarId]))
    if (event.repeat) await read
  }
  async editEvent(calendarId: string, eventId: string, change: { title?: string; start?: string; end?: string; description?: string }): Promise<string> {
    const ev = this.editableEvent(calendarId, eventId)
    const startsAt = change.start ?? ev.start
    const endsAt = change.end ?? ev.end
    if (!(new Date(endsAt).getTime() > new Date(startsAt).getTime())) throw new Error('The end must be after the start.')
    if (change.title !== undefined && !change.title.trim()) throw new Error('The title can’t be empty.')
    const timed = !ev.allDay
    const times = !change.start && !change.end ? {} : timed ? { ...(change.start ? { start: toUtc(change.start) } : {}), ...(change.end ? { end: toUtc(change.end) } : {}) } : { start: startsAt, end: endsAt, allDay: true }
    const { title, description } = change
    const fields = { ...(title !== undefined ? { title } : {}), ...(description !== undefined ? { description } : {}) }
    // A failed write is re-read too: it may have reached the calendar after all.
    const id = await this.showWhile(eventId, calendarId, { ...fields, start: startsAt, end: endsAt }, () => this.queueWrite(() => this.cal.userUpdate(calendarId, eventId, { ...fields, ...times })))
      .finally(() => void this.refreshCalendar(new Set([calendarId])))
    // Its busy/free override follows it to the new id.
    const overrides = this.settings.eventAvailability ?? {}
    const old = overrides[`${calendarId}:${eventId}`]
    if (old && id !== eventId) {
      const { [`${calendarId}:${eventId}`]: _drop, ...rest } = overrides
      await this.saveSettings({ eventAvailability: { ...rest, [`${calendarId}:${id}`]: old } })
    }
    return id
  }
  async deleteEvent(calendarId: string, eventId: string): Promise<void> {
    this.editableEvent(calendarId, eventId)
    await this.showWhile(eventId, calendarId, null, () => this.queueWrite(() => this.cal.userRemove(calendarId, eventId)))
      .finally(() => void this.refreshCalendar(new Set([calendarId])))
  }
  async setEventAvailability(eventKey: string, value: 'busy' | 'free' | null): Promise<void> {
    const eventAvailability = { ...(this.settings.eventAvailability ?? {}) }
    if (value) eventAvailability[eventKey] = value
    else delete eventAvailability[eventKey]
    await this.saveSettings({ eventAvailability })
  }
  // Agent C: block editing
  private blockById(blockId: string) {
    const b = this.currentPlan().blocks.find((x) => x.id === blockId)
    if (!b) throw new Error('That block is no longer in the plan. Try again after it refreshes.')
    return b
  }

  /** Same shape as the renderer's pinFromBlock: the block keeps its id and time. */
  private pinBlock(b: Plan['blocks'][number], taskIds: string[]) {
    this.vault.pin({ blockId: b.id, category: b.category, title: b.title, start: b.start, end: b.end, taskIds, ...(b.fill ? { fill: true } : {}) })
  }

  async addTaskToBlock(blockId: string, taskId: string) {
    const b = this.blockById(blockId)
    if (b.kind === 'break') throw new Error("Breaks can't hold tasks.")
    const label = `"${this.taskTitle(taskId)}" into ${b.title}`
    this.mutate(() => {
      this.vault.removeExclusion(b.id, b.start, taskId, label)
      const ids = b.chunks.map((c) => c.taskId)
      // Containers are the user's own events: never pinned, the planner fills them from the assignment.
      if (b.kind === 'container') this.vault.addAssignment(b.id, b.start, taskId, label)
      else if (!ids.includes(taskId)) this.pinBlock(b, [...ids, taskId])
    })
    if (b.kind !== 'container') await this.mirror([b.id])
  }

  async removeTaskFromBlock(blockId: string, taskId: string) {
    const b = this.blockById(blockId)
    const label = `"${this.taskTitle(taskId)}" out of ${b.title}`
    this.mutate(() => {
      this.vault.removeAssignment(b.id, b.start, taskId, label)
      if (b.kind === 'pinned') this.pinBlock(b, b.chunks.map((c) => c.taskId).filter((id) => id !== taskId))
      // A drawn block is also filled automatically: keep the planner from putting the task back.
      if (b.kind !== 'pinned' || b.fill) this.vault.addExclusion(b.id, b.start, taskId, label)
    })
    if (b.kind !== 'container') await this.mirror([b.id])
  }

  /** Planner blocks disappear (a synced one is removed from the calendar at the next Sync); containers just stop being filled. */
  async removeBlock(blockId: string) {
    const b = this.blockById(blockId)
    // Recorded time is nothing but its entry: no slot to keep free, nothing in a calendar.
    if (isAppOnlyLog(b.id))
      return void this.mutate(() => {
        this.vault.unpin(b.id)
        this.vault.unlog(b.id, b.start)
      })
    const label = `${b.title} ${b.start.slice(0, 16).replace('T', ' ')}`
    this.mutate(() => {
      if (b.kind === 'pinned') this.vault.unpin(b.id)
      // With auto planning its time stays empty until Re-plan, so the user can put something else there first.
      this.vault.dismissBlock(b.id, b.start, label, b.kind === 'container' || this.manual ? undefined : b.end)
    })
    if (b.kind !== 'container') await this.mirror([b.id])
  }

  async restoreBlock(block: Parameters<Api['restoreBlock']>[0]) {
    this.mutate(() => {
      this.vault.restoreBlock(block.id, block.start, `"${block.title}"`, block.end)
      if (block.kind === 'pinned')
        this.vault.pin({ blockId: block.id, category: block.category, title: block.title, start: block.start, end: block.end, taskIds: block.chunks.map((c) => c.taskId), ...(block.fill ? { fill: true } : {}), ...this.ownCalendar(block) })
    })
    if (block.kind === 'pinned') await this.mirror([block.id])
  }

  async dispose() {
    this.agents.stopAll()
    this.mcp?.close()
    if (this.refreshTimer) clearInterval(this.refreshTimer)
    if (this.scheduleTimer) clearInterval(this.scheduleTimer)
    // Unreviewed edits are never kept implicitly.
    this.context.cancel()
    await this.context.running
    this.context.undo()
    await this.vault.close()
    this.executor.close()
  }
}

/** A zone forced through the environment (tests, development) is never overridden. */
const fixedZone = Boolean(process.env.TZ)

function systemZone(): string | undefined {
  try {
    return realpathSync('/etc/localtime').split('/zoneinfo/')[1]
  } catch {
    return undefined
  }
}

/** The clock app data was saved in; older files only name the zone. */
const savedClock = (c: { clock?: Clock; zone?: string }): Clock | undefined => c.clock ?? (c.zone ? { zone: c.zone, today: '', trips: [] } : undefined)

const moveClock = <T extends { start: string; end: string }>(x: T, from: Clock): T => ({ ...x, start: rewall(x.start, from), end: rewall(x.end, from) })

const localISOIfZoned = (s: string) => (isZoned(s) ? localISO(new Date(s)) : s)

const doneTitle = (title: string) => `✓ ${title.replace(/\*\*|`/g, '')}`
