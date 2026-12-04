import type { HomeSection } from './home'
import type { TimeRecord, Timer } from './record'
import type { ZoneHistory } from './zones'
import type { ConnectInfo, FeedState, ResultStatus } from './feed'
import type { AccountProfile, Action, AgentDef, AgentsState, ChatModelOption, ChatOverride, FileHit, OrganizeChange, SourceDef } from './agents'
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
export type EventRepeat = 'daily' | 'weekdays' | 'weekly' | 'monthly'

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
  brief: { running: boolean; error?: string }
  /** Open tasks that appeared in the todo file from outside the app (an automation, Codex, Obsidian) and aren't reviewed yet. */
  newTaskIds: string[]
  agents: AgentsState
  feed: FeedState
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
  /** How to point outside tools at the app's MCP server. */
  connectInfo(): Promise<ConnectInfo>
  /** Writes the work-protocol skill into a Claude Code profile folder. */
  installSkill(dir: string): Promise<void>
  // time zones
  /** One-off: stores the weekly files' zone-less times as UTC. Returns the files rewritten. */
  convertTimes(history: ZoneHistory): Promise<number>
  // plan
  replan(): Promise<void>
  /** A preview of a full re-plan under one strategy (seed = Shuffle). Nothing changes until applyPlanOption. */
  planOption(key: PlanVariant, seed?: number): Promise<PlanOption>
  applyPlanOption(key: PlanVariant, seed?: number): Promise<void>
  pin(pin: Pin): Promise<void>
  unpin(blockId: string): Promise<void>
  logBlock(entry: LogEntry, pin?: Pin): Promise<void>
  unlog(blockId: string, start: string): Promise<void>
  // brief
  getBrief(date: string): Promise<BriefData>
  generateBrief(): Promise<void>
  /** Brief prompt: the user's editable instructions (vault BRIEF_PROMPT_FILE) + the fixed output format. */
  getBriefPrompt(): Promise<{ custom: string | null; defaultText: string; format: string }>
  saveBriefPrompt(text: string | null): Promise<void>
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
  /** Saves a previewed wish into the weeks it touches. `blocks`: the previewed blocks the user accepts (manual planning). */
  applyWish(wish: Wish, blocks?: Block[]): Promise<void>
  /** Manual planning: turns previewed blocks into the user's own time blocks and writes them to the calendar. */
  acceptBlocks(blocks: Block[]): Promise<void>
  /** Removes a date rule (e.g. from a wish) from a week. */
  removeWeekRule(week: string, ruleId: string): Promise<void>
  // docs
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
  closeCapture(): Promise<void>
  // context updates (agent edits the vault; user keeps or undoes)
  // agents (custom agents from the agents folder; built-ins are listed but run from their own place)
  /** ⌘⇧Space: `@agent message` runs that agent; any other text goes to the inbox. */
  capture(text: string): Promise<{ kind: 'inbox' } | { kind: 'agent'; agent: string }>
  runAgent(id: string, input: string): Promise<string>
  cancelRun(runId: string): Promise<void>
  /** A paused (over-budget) run starts once; `raise` also lifts the account's ceiling by 20 points. */
  allowRun(runId: string, raise: boolean): Promise<void>
  saveProfiles(list: AccountProfile[]): Promise<void>
  /** The central chat: `@agent` tags go to those agents; an untagged message goes to the coordinator agent. The thread is `agents.chats._central`. */
  centralSend(text: string, files?: string[]): Promise<void>
  /** A goal for a coordinator agent: it delegates to your other agents turn by turn; returns the goal id. */
  startGoal(coordinatorId: string, text: string): Promise<string>
  stopGoal(id: string): Promise<void>
  /** Continues a goal that stopped on a limit or a suspected loop. */
  resumeGoal(id: string): Promise<void>
  /** One chat turn with a custom agent: continues its conversation (Claude `--resume`, Codex `exec resume`); returns the run id. */
  /** `origin`: the conversation the text was handed over from (`_central` or an agent id); it gets a "Sent to" note. */
  chatSend(agentId: string, text: string, origin?: string, files?: string[]): Promise<string>
  /** Every account with its models and effort levels (the chat's model picker). */
  chatModels(): Promise<ChatModelOption[]>
  /** Switches one conversation's account, model and effort; null = the agent's own. */
  chatSetModel(agentId: string, o: ChatOverride | null): Promise<void>
  /** Files matching an `@` reference in a conversation (its folders and the vault). */
  chatFiles(agentId: string, query: string): Promise<FileHit[]>
  /** Opens the file dialog; returns the chosen paths. */
  chooseFiles(): Promise<string[]>
  /** Keeps a pasted image in app data and returns its path. */
  saveAttachment(agentId: string, name: string, base64: string): Promise<string>
  /** Forgets the agent's conversation and transcript. */
  chatReset(agentId: string): Promise<void>
  /** Usage log: which screen or feature was opened (name only). */
  track(kind: string, name: string): Promise<void>
  /** Sets (or with null clears) the folder one conversation works in. */
  chatSetFolder(agentId: string, folder: string | null): Promise<void>
  /** Sets the extra folders one conversation may use besides the agent's own. */
  chatSetExtraFolders(agentId: string, folders: string[]): Promise<void>
  /** Opens the folder dialog; returns the chosen folder. */
  chooseFolder(): Promise<string | null>
  /** Gmail sign-in (read mail, create drafts; never send) with the Google client set for the calendar. */
  connectGmail(): Promise<void>
  disconnectGmail(): Promise<void>
  /** Writes a sample agent's definition file into the agents folder. */
  addSampleAgent(id: string): Promise<void>
  saveSources(list: SourceDef[]): Promise<void>
  /** What an agent would receive from this source (first 4000 characters). */
  previewSource(id: string): Promise<string>
  testProfile(id: string): Promise<{ ok: boolean; message: string }>
  saveAgent(def: AgentDef): Promise<void>
  /** Models an account can run, for the agent editor's dropdown. Empty = the engine picks its own. */
  agentModels(profileId: string): Promise<string[]>
  deleteAgent(id: string): Promise<void>
  /** An agent's notes between runs (Markdown), for the editor. */
  agentMemory(id: string): Promise<string>
  saveAgentMemory(id: string, text: string): Promise<void>
  /** Scheduled agent work (created from a chat proposal): pause/resume or delete. */
  setRoutinePaused(id: string, paused: boolean): Promise<void>
  removeRoutine(id: string): Promise<void>
  /** Agents view organization: import or ignore a found file, set an agent's group, order groups, pin to Chat. */
  organizeAgents(change: OrganizeChange): Promise<void>
  /** Takes a note an agent kept on its own (a `remember` action) back out of its memory. */
  undoRemember(actionId: string): Promise<void>
  approveAction(id: string): Promise<Action>
  rejectAction(id: string): Promise<void>
  contextUpdate(instruction: string): Promise<ContextResult>
  contextCancel(): Promise<void>
  contextKeep(): Promise<void>
  /** Returns files left untouched because they changed since in a way that can't be safely separated. */
  contextUndo(): Promise<string[]>
}

export type ApiMethod = keyof Api

/** The renderer may call these and nothing else on the controller. Typed so it can't drift from Api. */
export const API_METHODS: Record<ApiMethod, true> = {
  getState: true, convertTimes: true, feedAccept: true, feedDismiss: true, feedResult: true, feedAddSuggested: true, connectInfo: true, installSkill: true, checkSetup: true, applySetup: true, runAgent: true, capture: true, cancelRun: true, allowRun: true, saveProfiles: true, saveSources: true, addSampleAgent: true, connectGmail: true, chatSend: true, chatModels: true, chatSetModel: true, chatFiles: true, chooseFiles: true, saveAttachment: true, centralSend: true, startGoal: true, stopGoal: true, resumeGoal: true, chatReset: true, track: true, chatSetFolder: true, chatSetExtraFolders: true, chooseFolder: true, disconnectGmail: true, previewSource: true, testProfile: true, saveAgent: true, agentModels: true, deleteAgent: true, agentMemory: true, saveAgentMemory: true, setRoutinePaused: true, removeRoutine: true,undoRemember: true, organizeAgents: true, approveAction: true, rejectAction: true, patchTask: true, addTask: true, deleteTask: true, indentTask: true, addSubtask: true, reorderTask: true,
  completeTask: true, skipOccurrence: true, addInbox: true, inboxToTask: true, removeInbox: true, replan: true, planOption: true,
  applyPlanOption: true, pin: true, unpin: true, logBlock: true, unlog: true, timerStart: true, timerStop: true, timerCancel: true, recordTime: true, planWrapUp: true, applyWrapUp: true, openHomeLayout: true, getBrief: true, generateBrief: true, getBriefPrompt: true,
  saveBriefPrompt: true, setCalendarVisible: true, setCalendarBusy: true, setEventAvailability: true, createEvent: true, acceptBlocks: true, editEvent: true, deleteEvent: true,
  addTaskToBlock: true, removeTaskFromBlock: true, removeBlock: true, postponeBlock: true, restoreBlock: true, releaseHold: true,
  listDocs: true, readDoc: true, writeDoc: true, savePreferences: true, saveSettings: true, chooseVault: true, revealVault: true,
  connectCalendar: true, disconnectCalendar: true, refreshCalendar: true, viewRange: true, syncPreview: true, syncApply: true, closeCapture: true,
  contextUpdate: true, contextCancel: true, contextKeep: true, contextUndo: true,
  setDayPick: true, setWeekGrid: true, setWeekNotes: true, archiveDone: true, suggestEstimates: true, applyEstimates: true, acknowledgeTasks: true, planWish: true, applyWish: true, removeWeekRule: true
}
