import type { HomeSection } from './home'
import type { TimeRecord, Timer } from './record'
import type { ZoneHistory } from './zones'
import type { AgentRun } from './agents'
import type { ConnectInfo, FeedState, ResultStatus } from './feed'
import type { CliInfo } from './engines'
import type {
  SetupCheck,
  Block,
  BriefData,
  CalEvent,
  ContextResult,
  CalendarStatus,
  DocContent,
  DocInfo,
  LogEntry,
  Pin,
  Plan,
  Preferences,
  Settings,
  SyncOp,
  TaskPatch,
  VaultState,
  Weekday
} from './types'

export interface EstimateSuggestion {
  taskId: string
  title: string
  section: string[]
  category: string
  minutes: number
  why: string
}

/** "Plan with a wish": a sentence turned into concrete, checkable changes for the next two weeks. */
export interface Wish {
  /** The days the request named: only those days are changed. */
  days?: string[]
  summary: string
  strategy?: PlanVariant
  /** Keep areas (empty = all work) out of part of a date, or cap them that date. */
  limits: { date: string; areas: string[]; maxMinutes: number; from?: string; to?: string }[]
  /** Hours set aside for an area on a date (replaces the grid cell for that weekday, that week only). */
  hours: { date: string; area: string; hours: number }[]
  /** Time on a date kept for one heading's tasks (e.g. a project): becomes a pinned block holding only them. */
  focus: { date: string; from: string; to: string; heading: string }[]
}

export type PlanVariant = 'balanced' | 'deadlines' | 'deep' | 'light'

/** The calendar's planning conversation so far. */
export interface WishThread {
  said: string[]
  /** The proposal on screen, not saved yet. */
  wish?: Wish
}

/** How a new event repeats, from its start date on, with no end. */
export type EventRepeat = 'daily' | 'weekdays' | 'weekly' | 'monthly' | { frequency: 'daily' | 'weekly' | 'monthly' | 'yearly'; interval: number }

/** A new event of the user's own. All-day: `start` and `end` are dates at midnight, end exclusive. */
export interface NewEvent {
  calendarId: string
  title: string
  start: string
  end: string
  allDay?: boolean
  description?: string
  repeat?: EventRepeat
}

export interface PlanMetrics {
  workHours: number
  deepHours: number
  /** Deadline warnings (overdue, at risk, losing slack). */
  atRisk: number
  unscheduled: number
  /** Work after 19:00. */
  eveningHours: number
  /** Task segments across blocks: each one is a switch. */
  switches: number
  /** Working hours with nothing in them. */
  freeHours: number
}

export interface PlanOption {
  key: PlanVariant
  label: string
  desc: string
  seed?: number
  plan: Plan
  metrics: PlanMetrics
}

export interface AppState {
  vault: VaultState
  calendar: CalendarStatus
  events: CalEvent[]
  plan: Plan
  /** Strategy of the current plan (Re-plan options); stays until another one is applied. */
  planVariant: { key: PlanVariant; label: string; seed?: number }
  settings: Settings
  /** Which AI CLIs were found on this computer. */
  cli: CliInfo[]
  /** Open tasks that appeared in the todo file from outside the app (an automation, Codex, Obsidian) and aren't reviewed yet. */
  newTaskIds: string[]
  feed: FeedState
  /** The last agent runs (status and every tool call, allowed or denied). */
  agents: AgentRun[]
  chatRun?: AgentRun
  /** The agents' own Claude login exists (the app-owned config folder). */
  agentsSignedIn: boolean
  gmail: { configured: boolean; connected: boolean; account?: string; fixturesAvailable?: boolean; oldSignIn?: boolean }
  /** Schedule of the mail-triage role and what the last tick did ("missed at 08:00, app was closed"). */
  assistantRuns: Partial<Record<import('./schedule').AssistantSlot, import('./schedule').SlotRun>>
  /** Home's sections, from the vault's layout file or the default. */
  home: HomeSection[]
  /** The running timer, kept across restarts. */
  timer: Timer | null
  /** Framework check of the vault (run at every start, so after every update) and what the Home checklist needs. */
  setup: { check: SetupCheck; synced: boolean }
}

export interface WrapEntry extends TimeRecord {
  /** The account says the task is done: offered, never ticked for the user. */
  finished: boolean
}

export interface WrapProposal {
  entries: WrapEntry[]
  /** What the answer held that couldn't be logged, and why. */
  dropped: string[]
}

/** Everything the renderer can ask the main process to do. */
export interface Api {
  getState(): Promise<AppState>
  /** Adds the Home layout file if the vault has none. Returns its path, to open it. */
  openHomeLayout(): Promise<string>
  // recorded time (kept in the app, never written to a calendar)
  /** One timer at a time; it may start without a name. */
  timerStart(init?: Partial<Omit<Timer, 'startedAt'>>): Promise<void>
  /** Logs the timed work as `record` (its times may be corrected) and ends the timer. */
  timerStop(record: TimeRecord): Promise<void>
  timerCancel(): Promise<void>
  /** Time logged after the fact. */
  recordTime(record: TimeRecord): Promise<void>
  /** Turns an account of the day into proposed time entries. Writes nothing. */
  planWrapUp(text: string): Promise<WrapProposal>
  /** Logs the accepted entries; a task is checked off only where `markDone` was ticked. */
  applyWrapUp(entries: (TimeRecord & { markDone?: boolean })[]): Promise<void>
  // vault setup (framework files)
  /** Re-runs the framework check. */
  checkSetup(): Promise<SetupCheck>
  /** Adds the missing framework files (never overwriting one). Returns the files written. */
  applySetup(): Promise<string[]>
  // tasks
  patchTask(taskId: string, patch: TaskPatch): Promise<void>
  addTask(section: string[], body: string): Promise<void>
  deleteTask(taskId: string): Promise<void>
  /** 'in': becomes a subtask of the task above it; 'out': back to its parent's level. Subtasks move along. */
  indentTask(taskId: string, dir: 'in' | 'out'): Promise<void>
  addSubtask(parentId: string, body: string): Promise<void>
  /** Move a task to sit right before/after another task at the same level (same parent, same section). */
  reorderTask(taskId: string, targetId: string, position: 'before' | 'after'): Promise<void>
  /** Check off now; outside a running block it's also logged as a short block ending now. */
  completeTask(taskId: string): Promise<void>
  /** Skip one occurrence of a repeating task: its due date moves on, the series stays. Returns the new due date. */
  skipOccurrence(taskId: string): Promise<string>
  // inbox
  addInbox(text: string): Promise<void>
  inboxToTask(itemId: string, text: string, section: string[]): Promise<void>
  removeInbox(itemId: string): Promise<void>
  // feed (what outside tools posted through the MCP server)
  /** Writes a proposed task, as edited by the user, into the todo file. */
  feedAccept(id: string, text: string, section: string[]): Promise<void>
  feedDismiss(id: string): Promise<void>
  feedResult(path: string, status: ResultStatus): Promise<void>
  /** Adds one of the follow-up tasks a result suggests. */
  feedAddSuggested(path: string, task: string, section: string[]): Promise<void>
  /** Starts an agent run of a role (the mail triage on the test mailbox); returns the run id. */
  askAssistant(conversation: string): Promise<string>
  runAgent(roleId: string): Promise<string>
  cancelAgent(runId: string): Promise<void>
  /** Opens Terminal to sign in to Claude in the agents' own folder. */
  signInAgents(): Promise<void>
  connectGmail(): Promise<void>
  disconnectGmail(): Promise<void>
  cleanupOldGoogle(): Promise<void>
  dismissAssistantWrapUp(runId: string): Promise<void>
  saveAssistantWrapUp(runId: string): Promise<void>
  /** A baseline tap: card useful or not, or "something was missed". The date is the local day. */
  addRating(rating: import('./ratings').Rating): Promise<void>
  /** How to point outside tools at the app's MCP server. */
  connectInfo(): Promise<ConnectInfo>
  /** Writes the work-protocol skill into a Claude Code profile folder. */
  installSkill(dir: string): Promise<void>
  // housekeeping (docs/planner.md "Cleaning up")
  /** What is older than its retention, and how many files Undo can bring back. */
  cleanupPreview(): Promise<import('./cleanup').CleanupPreview>
  /** Deletes the previewed files (`where:path` keys, only those still listed). Returns how many. */
  cleanupRun(keys: string[]): Promise<number>
  /** Brings back what the last cleanup deleted. Returns how many. */
  cleanupUndo(): Promise<number>
  // time zones
  /** One-off: stores the weekly files' zone-less times as UTC. Returns the files rewritten. */
  convertTimes(history: ZoneHistory): Promise<number>
  // plan
  replan(): Promise<void>
  /** A preview of a full re-plan under one strategy (seed = Shuffle). Nothing changes until applyPlanOption. */
  planOption(key: PlanVariant, seed?: number): Promise<PlanOption>
  /**
   * Accepts a preview: `reviewed` is its plan, `add` the blocks drawn in manual planning. When it would come
   * out differently now, nothing is applied and the new preview comes back.
   */
  applyPlanOption(key: PlanVariant, seed: number | undefined, reviewed: Block[], add?: Block[]): Promise<PlanOption | undefined>
  pin(pin: Pin): Promise<void>
  unpin(blockId: string): Promise<void>
  logBlock(entry: LogEntry, pin?: Pin): Promise<void>
  unlog(blockId: string, start: string): Promise<void>
  // brief
  getBrief(date: string): Promise<BriefData>
  // calendar display & availability
  setCalendarVisible(calendarName: string, visible: boolean): Promise<void>
  setCalendarBusy(calendarName: string, busy: boolean): Promise<void>
  setEventAvailability(eventKey: string, value: 'busy' | 'free' | null): Promise<void>
  /** A real event the user makes by hand, written at once. Never to a protected or read-only calendar. */
  createEvent(event: NewEvent): Promise<void>
  /** The user's own hand edit of one of their events (one occurrence). Never planner, protected or read-only calendars. */
  /** Returns the event's id afterwards (it can change when a macOS event moves). */
  editEvent(calendarId: string, eventId: string, change: { title?: string; start?: string; end?: string; description?: string }): Promise<string>
  deleteEvent(calendarId: string, eventId: string): Promise<void>
  // block editing
  addTaskToBlock(blockId: string, taskId: string): Promise<void>
  removeTaskFromBlock(blockId: string, taskId: string): Promise<void>
  removeBlock(blockId: string): Promise<void>
  /** Postpone all open tasks in a block until a date (null: stop postponing them). */
  postponeBlock(blockId: string, until: string | null): Promise<void>
  /** Undo a removal: un-dismiss and, for a block that was pinned, pin it again. */
  restoreBlock(block: Block): Promise<void>
  /** Let the planner use time that was held empty after a removal. */
  releaseHold(start: string, end: string): Promise<void>
  /** "One day per week" day rule: this week's day; null lets the planner pick. */
  setDayPick(week: string, ruleId: string, day: string | null): Promise<void>
  /** This week's own hours per area per weekday; null goes back to the Settings grid. */
  setWeekGrid(week: string, grid: Record<string, Partial<Record<Weekday, number>>> | null): Promise<void>
  setWeekNotes(week: string, notes: string): Promise<void>
  /** Weekly review: moves checked tasks to archiveFile(year). Returns how many moved. */
  archiveDone(): Promise<number>
  /** Claude Haiku or Codex (settings.askEngine) suggests ~estimates for open tasks without one (no tools; nothing is written). */
  suggestEstimates(): Promise<EstimateSuggestion[]>
  /** Writes the estimates the user accepted. */
  applyEstimates(minutesById: Record<string, number>): Promise<void>
  /** Marks tasks added outside the app as reviewed. */
  acknowledgeTasks(ids: string[]): Promise<void>
  /** Claude Haiku or Codex (settings.askEngine) turns a sentence into a Wish; previewed as a plan, nothing is saved. */
  planWish(text: string, thread?: WishThread): Promise<{ wish: Wish; changes: string[]; option: PlanOption }>
  /**
   * Saves a previewed wish into the weeks it touches. `blocks`: the previewed blocks the user accepts (manual planning).
   * Refused like applyPlanOption when `reviewed`, the previewed plan, would come out differently now.
   */
  applyWish(wish: Wish, blocks: Block[], reviewed: Block[]): Promise<{ wish: Wish; changes: string[]; option: PlanOption } | undefined>
  /** Manual planning: turns previewed blocks into the user's own time blocks and writes them to the calendar. */
  acceptBlocks(blocks: Block[]): Promise<void>
  /** Removes a date rule (e.g. from a wish) from a week. */
  removeWeekRule(week: string, ruleId: string): Promise<void>
  // docs
  /** Every project's dashboard. Read-only. */
  dashboards(): Promise<import('./dashboard').DashboardList>
  /** A project's task counts over the last weeks, from the vault's git history. Read-only. */
  projectHistory(project: string): Promise<import('./dashboard').ProjectHistory | null>
  /** The user's click on "Set due date": writes or removes (null) the hub's deadline line, nothing else. False: the
   * line shares a comment delimiter, so nothing was written. */
  setProjectDeadline(project: string, day: string | null): Promise<boolean>
  /** Brings the Up.computer app to the front. */
  openUpComputer(): Promise<void>
  listDocs(): Promise<DocInfo[]>
  readDoc(path: string): Promise<DocContent>
  writeDoc(path: string, content: string, baseHash: string): Promise<DocContent>
  // preferences & settings
  savePreferences(prefs: Preferences): Promise<void>
  saveSettings(settings: Partial<Settings>): Promise<void>
  chooseVault(): Promise<string | null>
  revealVault(path?: string): Promise<void>
  // calendar
  connectCalendar(): Promise<void>
  disconnectCalendar(): Promise<void>
  refreshCalendar(): Promise<void>
  /** The dates on screen (YYYY-MM-DD, inclusive): events outside the usual window are read too. */
  viewRange(first: string, last: string): Promise<void>
  /** With `day` (YYYY-MM-DD) the diff covers that one day only; otherwise the whole syncDays window. */
  syncPreview(day?: string): Promise<{ ops: SyncOp[]; problems: string[] }>
  syncApply(ops: SyncOp[]): Promise<{ done: number; failed: string[] }>
  /** Usage log: which screen or feature was opened (name only). */
  track(kind: string, name: string): Promise<void>
  // context updates (an AI edits the vault; the user keeps or undoes)
  contextUpdate(instruction: string): Promise<ContextResult>
  contextCancel(): Promise<void>
  contextKeep(): Promise<void>
  /** Returns files left untouched because they changed since in a way that can't be safely separated. */
  contextUndo(): Promise<string[]>
}

export type ApiMethod = keyof Api

/** The renderer may call these and nothing else on the controller. Typed so it can't drift from Api. */
export const API_METHODS: Record<ApiMethod, true> = {
  getState: true, convertTimes: true, feedAccept: true, feedDismiss: true, feedResult: true, feedAddSuggested: true, runAgent: true, askAssistant: true, cancelAgent: true, signInAgents: true, connectGmail: true, disconnectGmail: true, cleanupOldGoogle: true, dismissAssistantWrapUp: true, saveAssistantWrapUp: true, addRating: true, connectInfo: true, cleanupPreview: true, cleanupRun: true, cleanupUndo: true, installSkill: true, checkSetup: true, applySetup: true, track: true, patchTask: true, addTask: true, deleteTask: true, indentTask: true, addSubtask: true, reorderTask: true,
  completeTask: true, skipOccurrence: true, addInbox: true, inboxToTask: true, removeInbox: true, replan: true, planOption: true,
  applyPlanOption: true, pin: true, unpin: true, logBlock: true, unlog: true, timerStart: true, timerStop: true, timerCancel: true, recordTime: true, planWrapUp: true, applyWrapUp: true, openHomeLayout: true, getBrief: true,   setCalendarVisible: true, setCalendarBusy: true, setEventAvailability: true, createEvent: true, acceptBlocks: true, editEvent: true, deleteEvent: true,
  addTaskToBlock: true, removeTaskFromBlock: true, removeBlock: true, postponeBlock: true, restoreBlock: true, releaseHold: true,
  dashboards: true, projectHistory: true, setProjectDeadline: true, openUpComputer: true, listDocs: true, readDoc: true, writeDoc: true, savePreferences: true, saveSettings: true, chooseVault: true, revealVault: true,
  connectCalendar: true, disconnectCalendar: true, refreshCalendar: true, viewRange: true, syncPreview: true, syncApply: true,
  contextUpdate: true, contextCancel: true, contextKeep: true, contextUndo: true,
  setDayPick: true, setWeekGrid: true, setWeekNotes: true, archiveDone: true, suggestEstimates: true, applyEstimates: true, acknowledgeTasks: true, planWish: true, applyWish: true, removeWeekRule: true
}
