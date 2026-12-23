import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, relative, resolve } from 'node:path'
import { watch, type FSWatcher } from 'chokidar'
import type { ResultItem } from '@shared/feed'
import type { BriefData, DocContent, DocInfo, LogEntry, Pin, Preferences, TaskPatch, VaultState, WeekData, WeekOverrides, Weekday } from '@shared/types'
import { withRating, type Rating } from '@shared/ratings'
import { isoDate, isoWeek, parseDate } from '@shared/time'
import { hubForWriting, readArchive, readDashboard, readProjects, formerIds, timeIds } from './dashboard'
import { historyPoints, weekEnds } from './history'
import { inProject, isDay, resultProject, type DashboardList, type ProjectHistory } from '@shared/dashboard'
import { parseInbox, parseTasks } from './parser'
import { addInboxItem, addSubtask, deleteTask, indentTask, insertTask, patchTask, removeInboxItem, reorderTask, setHubDeadline, stampLastUpdated, takeDone } from './edits'
import { AGENT_OUTPUT_DIR, ARCHIVE_DIR, CONTEXT_DIR, DECISIONS_DIR, INBOX_FILE, PREFERENCES_FILE, PROJECTS_DIR, PROMPTS_DIR, TASKS_DIR, TODOS_FILE, WEEKLY_DIR, WORKFLOWS_DIR, archiveFile, briefFile, hubFile, weeklyFile } from '@shared/paths'
import { DEFAULT_PREFERENCES, parsePreferences, serializePreferences } from './preferences'
import { parseResult, patchResult, serializeResult } from './results'
import { hasNaiveTimes, parseWeekly, serializeWeekly } from './weekly'
import { currentZone, legacyToUtc, toWall, type ZoneHistory } from '@shared/zones'
import { deadlineEnd, isZone } from '@shared/deadline'
import { editTokens, parseTokens } from '@shared/tokens'
import { VaultGit } from './git'

const DOC_GROUPS: [string, string][] = [
  [CONTEXT_DIR, 'Context'],
  [PROJECTS_DIR, 'Projects'],
  [TASKS_DIR, 'Task notes'],
  [DECISIONS_DIR, 'Decisions'],
  [WORKFLOWS_DIR, 'Workflows'],
  [PROMPTS_DIR, 'Prompts']
]

const sha = (s: string) => createHash('sha1').update(s).digest('hex')

export class VaultService {
  private watcher: FSWatcher | null = null
  private changeTimer: NodeJS.Timeout | null = null
  /** Called with the ids of tasks the app's own edits create, so only lines added elsewhere count as new. */
  onOwnTaskIds: (ids: string[]) => void = () => {}
  /** What the app itself last wrote per file: the watcher event that write causes is not news. */
  private ownWrites = new Map<string, string>()
  /** Settings: the zone for deadlines that name none. While set, deadlines the app writes record theirs. */
  deadlineZone: () => string | undefined = () => undefined
  readonly git: VaultGit

  constructor(
    readonly root: string,
    autoCommit: () => boolean,
    private onChange: () => void
  ) {
    this.git = new VaultGit(root, autoCommit, onChange)
  }

  private abs(rel: string) {
    const p = resolve(this.root, rel)
    if (relative(this.root, p).startsWith('..')) throw new Error(`Path outside vault: ${rel}`)
    return p
  }

  read(rel: string): string | null {
    const p = this.abs(rel)
    return existsSync(p) ? readFileSync(p, 'utf8') : null
  }

  dashboard(project: string) {
    return readDashboard(this.root, project)
  }

  dashboards(): DashboardList {
    const todos = this.abs(TODOS_FILE)
    const results = this.results().filter((r) => r.status !== 'dismissed')
    const archive = readArchive(this.root, this.preferences.categories)
    const { tasks: open, sections } = parseTasks(this.read(TODOS_FILE) ?? '', TODOS_FILE, this.preferences.categories, new Date())
    const projects = readProjects(this.root, sections, (archive ?? []).map((t) => ({ path: t.section, category: t.category })))
    const ids = projects.map((p) => p.id)
    const owned = results.map((r) => ({ ...r, project: resultProject(r.ref, ids) }))
    return {
      readAt: new Date().toISOString(),
      tasksChangedAt: existsSync(todos) ? statSync(todos).mtime.toISOString() : undefined,
      projects: projects.map((p) => {
        const archived = archive && archive.filter((t) => inProject(t, p))
        const former = formerIds([...open, ...(archived ?? [])]).slice(open.length)
        return {
          ...p,
          results: owned.filter((r) => r.project === p.id).slice(0, 5).map(({ path, title, source, created, ref }) => ({ path, title, source, created, ref })),
          archived: archived && archived.map(({ status, title, archivedOn }, i) => ({ status, title, archivedOn, ids: former[i] })),
          timeIds: timeIds([...open.filter((t) => inProject(t, p)), ...(archived ?? [])])
        }
      })
    }
  }

  /** The project's counts at the end of each of the last weeks and now; null when there is no such project. */
  async projectHistory(id: string, now = new Date()): Promise<ProjectHistory | null> {
    const project = this.dashboards().projects.find((p) => p.id === id)
    if (!project) return null
    const past = await weekEnds(this.root, now)
    const names = existsSync(this.abs(ARCHIVE_DIR)) ? readdirSync(this.abs(ARCHIVE_DIR)).filter((f) => /^done-\d{4}\.md$/.test(f)) : []
    const current = { todos: this.read(TODOS_FILE) ?? '', archives: names.map((f) => this.read(`${ARCHIVE_DIR}/${f}`) ?? '') }
    const categories = this.preferences.categories
    const todos = this.state().tasks.filter((t) => inProject(t, project))
    const ids = new Set([...todos.map((t) => t.id), ...project.timeIds])
    const checkOffs = Object.values(this.weeks()).flatMap((w) => w.log)
      .filter((l) => l.blockId.startsWith('done:') && l.status !== 'skipped' && l.taskIds?.some((id) => ids.has(id)))
      .map((l) => ({ day: isoDate(new Date(l.start)), title: l.title, taskIds: l.taskIds }))
    return { git: past !== null, points: historyPoints(past, current, checkOffs, project, categories, now) }
  }

  /** The user's click: the one line of a project hub the app writes. Read again from disk just before. False: refused
   * because of a comment, and nothing was written. */
  setProjectDeadline(id: string, day: string | null): boolean {
    if (day !== null && !isDay(day)) throw new Error('That is not a date.')
    const text = hubForWriting(this.root, id)
    const next = setHubDeadline(text, day)
    if (next === null) return false
    if (next !== text) this.write(hubFile(id), next, `${day ? `due date ${day}` : 'remove the due date'} for ${id}`)
    return true
  }

  private write(rel: string, text: string, message: string) {
    const p = this.abs(rel)
    mkdirSync(dirname(p), { recursive: true })
    writeFileSync(p, text)
    this.ownWrites.set(p, text)
    this.git.record(rel, message)
  }

  /** Read-modify-write against the file as it is on disk right now. */
  private update(rel: string, fn: (text: string) => string, message: string) {
    const text = this.read(rel)
    if (text === null) throw new Error(`${rel} not found in the vault.`)
    const next = fn(text)
    if (next === text) return
    this.write(rel, next, message)
    if (rel === TODOS_FILE) {
      const cats = this.preferences.categories
      const before = new Set(parseTasks(text, TODOS_FILE, cats, new Date()).tasks.map((t) => t.id))
      this.onOwnTaskIds(parseTasks(next, TODOS_FILE, cats, new Date()).tasks.map((t) => t.id).filter((id) => !before.has(id)))
    }
  }

  get preferences(): Preferences {
    const text = this.read(PREFERENCES_FILE)
    return text ? parsePreferences(text) : DEFAULT_PREFERENCES
  }

  state(): VaultState {
    const errors: string[] = []
    const today = new Date()
    const prefs = this.preferences
    const todos = this.read(TODOS_FILE)
    if (todos === null) errors.push(`${TODOS_FILE} not found.`)
    const { tasks, sections } = todos ? parseTasks(todos, TODOS_FILE, prefs.categories, today) : { tasks: [], sections: [] }
    const fallback = this.deadlineZone()
    for (const t of tasks) {
      const zone = t.dueZone ?? fallback
      if (t.due && zone && isZone(zone)) t.dueEnd = deadlineEnd(t.due, zone)
    }
    const inboxText = this.read(INBOX_FILE)
    return {
      vaultPath: this.root,
      tasks,
      sections,
      inbox: inboxText ? parseInbox(inboxText, INBOX_FILE) : [],
      preferences: prefs,
      preferencesFileExists: this.read(PREFERENCES_FILE) !== null,
      weeks: this.weeks(),
      naiveTimes: this.hasNaiveTimes(),
      errors
    }
  }

  private weekTexts(): [string, string][] {
    const dir = this.abs(WEEKLY_DIR)
    if (!existsSync(dir)) return []
    return readdirSync(dir).flatMap((f) => {
      const m = f.match(/^(\d{4}-W\d{2})\.md$/)
      return m ? [[m[1], readFileSync(join(dir, f), 'utf8')] as [string, string]] : []
    })
  }

  /** The weekly files as stored, by file. */
  private weekFiles(): Record<string, WeekData> {
    return Object.fromEntries(this.weekTexts().map(([w, text]) => [w, parseWeekly(text, w)]))
  }

  /**
   * Weeks as seen from the current zone: after a zone change a log entry or pin near Sunday midnight
   * counts in the neighbouring week, whichever file holds it. Notes and overrides stay with their file.
   */
  weeks(): Record<string, WeekData> {
    const files = this.weekFiles()
    const out: Record<string, WeekData> = Object.fromEntries(Object.entries(files).map(([w, d]) => [w, { ...d, log: [], pins: [] }]))
    const at = (start: string) => {
      const w = isoWeek(new Date(start))
      return (out[w] ??= { week: w, log: [], pins: [] })
    }
    for (const d of Object.values(files)) {
      for (const e of d.log) at(e.start).log.push(e)
      for (const p of d.pins) at(p.start).pins.push(p)
    }
    return out
  }

  /** Old files with zone-less times are kept in that form until converted, so nothing is read as the wrong zone twice. */
  hasNaiveTimes(): boolean {
    return this.weekTexts().some(([, text]) => hasNaiveTimes(text))
  }

  /** One-off: rewrites zone-less weekly times as UTC, reading them as `history` says. Returns the files changed. */
  convertTimes(history: ZoneHistory): number {
    const old = this.weekTexts().filter(([, text]) => hasNaiveTimes(text))
    for (const [week, text] of old) {
      const data = parseWeekly(text, week, (s) => toWall(legacyToUtc(s, history)))
      this.write(weeklyFile(week), serializeWeekly(data, this.preferences.categories, true), `store times in UTC (${history.zone} until ${history.until}, then ${history.after})`)
    }
    return old.length
  }

  private updateWeek(week: string, fn: (w: WeekData) => void, message: string) {
    const rel = weeklyFile(week)
    const text = this.read(rel)
    const data = text ? parseWeekly(text, week) : { week, log: [], pins: [] }
    fn(data)
    this.write(rel, serializeWeekly(data, this.preferences.categories, !this.hasNaiveTimes()), message)
  }

  // --- tasks ---------------------------------------------------------------
  /** A new deadline records the zone it was made in. */
  private zoned(body: string): string {
    const t = parseTokens(body, new Date())
    return this.deadlineZone() && t.due && !t.dueZone ? editTokens(body, { dueZone: currentZone() }, new Date()) : body
  }

  patchTask(taskId: string, patch: TaskPatch, label: string) {
    const prefs = this.preferences
    this.update(
      TODOS_FILE,
      (text) => {
        const task = parseTasks(text, TODOS_FILE, prefs.categories, new Date()).tasks.find((t) => t.id === taskId)
        // Moving an existing deadline keeps its zone; giving a line its first one records the current zone.
        const fresh = this.deadlineZone() && patch.due && patch.dueZone === undefined && task && (!task.due || task.dueFromParent)
        return patchTask(text, TODOS_FILE, taskId, fresh ? { ...patch, dueZone: currentZone() } : patch, prefs.categories, new Date())
      },
      label
    )
  }

  addTask(section: string[], body: string) {
    this.update(TODOS_FILE, (t) => insertTask(t, section, this.zoned(body)), `add "${body}"`)
  }

  indentTask(taskId: string, dir: 'in' | 'out', title: string) {
    const prefs = this.preferences
    this.update(TODOS_FILE, (t) => indentTask(t, TODOS_FILE, taskId, dir, prefs.categories, new Date()), `${dir === 'in' ? 'nest' : 'un-nest'} "${title}"`)
  }

  reorderTask(taskId: string, targetId: string, position: 'before' | 'after', title: string) {
    const prefs = this.preferences
    this.update(TODOS_FILE, (t) => reorderTask(t, TODOS_FILE, taskId, targetId, position, prefs.categories, new Date()), `reorder "${title}"`)
  }

  addSubtask(parentId: string, body: string, parentTitle: string) {
    const prefs = this.preferences
    this.update(TODOS_FILE, (t) => addSubtask(t, TODOS_FILE, parentId, this.zoned(body), prefs.categories, new Date()), `add "${body}" under "${parentTitle}"`)
  }

  deleteTask(taskId: string, title: string) {
    const prefs = this.preferences
    this.update(TODOS_FILE, (t) => deleteTask(t, TODOS_FILE, taskId, prefs.categories, new Date()), `delete "${title}"`)
  }

  // --- inbox ---------------------------------------------------------------
  addInbox(text: string) {
    this.update(INBOX_FILE, (t) => addInboxItem(t, text, new Date()), `capture "${text}"`)
  }

  inboxToTask(itemId: string, text: string, section: string[]) {
    this.addTask(section, text)
    this.update(INBOX_FILE, (t) => removeInboxItem(t, INBOX_FILE, itemId), `move inbox item to ${section.join(' › ')}`)
  }

  removeInbox(itemId: string) {
    this.update(INBOX_FILE, (t) => removeInboxItem(t, INBOX_FILE, itemId), 'remove inbox item')
  }

  // --- log & pins ----------------------------------------------------------
  logBlock(entry: LogEntry, pin?: Pin) {
    const week = isoWeek(new Date(entry.start))
    // A replaced entry may sit in another week's file.
    for (const [w, data] of Object.entries(this.weekFiles())) {
      if (w !== week && data.log.some((l) => l.blockId === entry.blockId)) this.updateWeek(w, (d) => (d.log = d.log.filter((l) => l.blockId !== entry.blockId)), 'move log entry')
    }
    this.updateWeek(
      week,
      (w) => {
        w.log = w.log.filter((l) => l.blockId !== entry.blockId)
        w.log.push(entry)
        if (pin && !w.pins.some((p) => p.blockId === pin.blockId)) w.pins.push(pin)
      },
      `log ${entry.actualMin} min on "${entry.title}"`
    )
  }

  /** A baseline tap goes into the weekly file of the day it was given. */
  addRating(r: Rating) {
    this.updateWeek(isoWeek(parseDate(r.date)), (w) => (w.ratings = withRating(w.ratings, r)), `rating: ${r.kind}`)
  }

  unlog(blockId: string, _start: string) {
    for (const [week, data] of Object.entries(this.weekFiles())) {
      if (data.log.some((l) => l.blockId === blockId)) this.updateWeek(week, (w) => (w.log = w.log.filter((l) => l.blockId !== blockId)), 'remove log entry')
    }
  }

  pin(pin: Pin) {
    // A calendar picked for the block stays with it when it moves or its tasks change.
    const old = Object.values(this.weekFiles()).flatMap((w) => w.pins).find((p) => p.blockId === pin.blockId)
    if (!pin.calendar && old?.calendar && old.category === pin.category) pin = { ...pin, calendar: old.calendar }
    // A block may move across weeks: drop it everywhere first.
    for (const [week, data] of Object.entries(this.weekFiles())) {
      if (data.pins.some((p) => p.blockId === pin.blockId)) this.updateWeek(week, (w) => (w.pins = w.pins.filter((p) => p.blockId !== pin.blockId)), 'move block')
    }
    this.updateWeek(isoWeek(new Date(pin.start)), (w) => w.pins.push(pin), `pin "${pin.title}" at ${pin.start.slice(0, 16).replace('T', ' ')}`)
  }

  unpin(blockId: string) {
    for (const [week, data] of Object.entries(this.weekFiles())) {
      if (data.pins.some((p) => p.blockId === blockId)) this.updateWeek(week, (w) => (w.pins = w.pins.filter((p) => p.blockId !== blockId)), 'unpin block')
    }
  }

  // --- manual block edits (weekly overrides, in the week of the block's start) ---
  private updateOverrides(start: string, fn: (o: WeekOverrides) => void, message: string) {
    this.updateWeek(
      isoWeek(new Date(start)),
      (w) => {
        const o = w.overrides ?? {}
        fn(o)
        w.overrides = o
      },
      message
    )
  }

  addAssignment(blockId: string, start: string, taskId: string, label = `"${taskId}" into ${blockId}`) {
    this.updateOverrides(
      start,
      (o) => {
        const list = (o.assignments ??= [])
        const a = list.find((x) => x.blockId === blockId)
        if (!a) list.push({ blockId, taskIds: [taskId] })
        else if (!a.taskIds.includes(taskId)) a.taskIds.push(taskId)
      },
      `put ${label}`
    )
  }

  /** No-op (no write, no commit) when the pair isn't stored. */
  removeAssignment(blockId: string, start: string, taskId: string, label = `"${taskId}" from ${blockId}`) {
    const o = this.weeks()[isoWeek(new Date(start))]?.overrides
    if (!o?.assignments?.some((a) => a.blockId === blockId && a.taskIds.includes(taskId))) return
    this.updateOverrides(
      start,
      (o) => (o.assignments = (o.assignments ?? []).map((a) => (a.blockId === blockId ? { ...a, taskIds: a.taskIds.filter((t) => t !== taskId) } : a))),
      `unassign ${label}`
    )
  }

  addExclusion(blockId: string, start: string, taskId: string, label = `"${taskId}" from ${blockId}`) {
    this.updateOverrides(
      start,
      (o) => {
        const list = (o.exclusions ??= [])
        if (!list.some((x) => x.blockId === blockId && x.taskId === taskId)) list.push({ blockId, taskId })
      },
      `take ${label}`
    )
  }

  /** No-op (no write, no commit) when the pair isn't stored. */
  removeExclusion(blockId: string, start: string, taskId: string, label = `"${taskId}" in ${blockId}`) {
    const o = this.weeks()[isoWeek(new Date(start))]?.overrides
    if (!o?.exclusions?.some((x) => x.blockId === blockId && x.taskId === taskId)) return
    this.updateOverrides(start, (o) => (o.exclusions = (o.exclusions ?? []).filter((x) => !(x.blockId === blockId && x.taskId === taskId))), `allow ${label}`)
  }

  restoreBlock(blockId: string, start: string, label = blockId, end?: string) {
    const o = this.weeks()[isoWeek(new Date(start))]?.overrides
    const held = end && o?.holds?.some((h) => h.start === start && h.end === end)
    if (!o?.dismissed?.includes(blockId) && !held) return
    this.updateOverrides(
      start,
      (o) => {
        o.dismissed = (o.dismissed ?? []).filter((id) => id !== blockId)
        o.holds = (o.holds ?? []).filter((h) => !(h.start === start && h.end === end))
      },
      `restore block ${label}`
    )
  }

  /** `end` given: the block's time is also held empty until the next Re-plan. */
  dismissBlock(blockId: string, start: string, label = blockId, end?: string) {
    this.updateOverrides(
      start,
      (o) => {
        const list = (o.dismissed ??= [])
        if (!list.includes(blockId)) list.push(blockId)
        // Its manual contents go with it.
        o.assignments = (o.assignments ?? []).filter((a) => a.blockId !== blockId)
        o.exclusions = (o.exclusions ?? []).filter((x) => x.blockId !== blockId)
        if (end && !(o.holds ?? []).some((h) => h.start === start && h.end === end)) (o.holds ??= []).push({ start, end })
      },
      `remove block ${label}`
    )
  }

  releaseHold(start: string, end: string) {
    const o = this.weeks()[isoWeek(new Date(start))]?.overrides
    if (!o?.holds?.some((h) => h.start === start && h.end === end)) return
    this.updateOverrides(start, (o) => (o.holds = (o.holds ?? []).filter((h) => !(h.start === start && h.end === end))), `free up ${start.slice(0, 16).replace('T', ' ')}`)
  }

  /** Re-plan: held time that hasn't passed yet becomes plannable again. */
  /** "One day per week" rule: this week's day (null: let the planner pick again). */
  setDayPick(week: string, ruleId: string, day: string | null) {
    this.updateWeek(
      week,
      (w) => {
        const picks = { ...(w.overrides?.dayPicks ?? {}) }
        if (day) picks[ruleId] = day
        else delete picks[ruleId]
        w.overrides = { ...w.overrides, dayPicks: picks }
      },
      day ? `${ruleId} on ${day}` : `${ruleId}: planner picks the day`
    )
  }

  /** This week's own grid hours (null: back to the grid from Settings). */
  setWeekGrid(week: string, grid: Record<string, Partial<Record<Weekday, number>>> | null) {
    this.updateWeek(week, (w) => (w.overrides = { ...w.overrides, grid: grid ?? undefined }), grid ? `hours for ${week}` : `${week} uses the usual hours`)
  }

  /** Day rules and grid of a week, as written by "Plan with a wish". */
  setWeekPlanOverrides(week: string, o: Pick<WeekOverrides, 'dayRules' | 'grid'>, message: string) {
    this.updateWeek(week, (w) => (w.overrides = { ...w.overrides, dayRules: o.dayRules, grid: o.grid }), message)
  }

  removeWeekRule(week: string, ruleId: string) {
    this.updateWeek(week, (w) => (w.overrides = { ...w.overrides, dayRules: (w.overrides?.dayRules ?? []).filter((r) => r.id !== ruleId) }), 'remove a wish')
  }

  setWeekNotes(week: string, notes: string) {
    this.updateWeek(week, (w) => (w.notes = notes.trim() || undefined), `focus for ${week}`)
  }

  /** Moves checked tasks from the todo file to this year's archive file. Returns how many tasks moved. */
  archiveDone(now: Date): number {
    const text = this.read(TODOS_FILE)
    if (text === null) throw new Error(`${TODOS_FILE} not found in the vault.`)
    const { text: rest, taken } = takeDone(text, TODOS_FILE, this.preferences.categories, now)
    if (!taken.length) return 0
    const rel = archiveFile(String(now.getFullYear()))
    const archive = this.read(rel) ?? `# Done tasks ${now.getFullYear()}\n\nChecked tasks moved out of \`${TODOS_FILE}\` by the AI Center app in the weekly review. The app only appends here.\n`
    const bySection = new Map<string, string[]>()
    for (const t of taken) bySection.set(t.section.join(' › ') || 'No heading', [...(bySection.get(t.section.join(' › ') || 'No heading') ?? []), ...t.lines])
    const block = [`## ${isoDate(now)} (${isoWeek(now)})`, '', ...[...bySection].flatMap(([sec, lines]) => [`### ${sec}`, ...lines, ''])].join('\n')
    const count = taken.reduce((n, t) => n + t.lines.filter((l) => /^\s*[-*+] \[[x-]\]/i.test(l)).length, 0)
    this.write(rel, `${archive.trimEnd()}\n\n${block}`, `archive ${count} done task${count === 1 ? '' : 's'}`)
    this.write(TODOS_FILE, rest, `archive ${count} done task${count === 1 ? '' : 's'}`)
    return count
  }

  clearHolds(now: Date) {
    for (const [week, data] of Object.entries(this.weeks())) {
      if (!data.overrides?.holds?.some((h) => new Date(h.end) > now)) continue
      this.updateWeek(week, (w) => (w.overrides = { ...w.overrides, holds: (w.overrides?.holds ?? []).filter((h) => new Date(h.end) <= now) }), 'release held time')
    }
  }

  // --- preferences ---------------------------------------------------------
  savePreferences(prefs: Preferences) {
    this.write(PREFERENCES_FILE, serializePreferences(prefs, this.read(PREFERENCES_FILE) ?? undefined), 'update planner preferences')
  }

  // --- brief ---------------------------------------------------------------
  /** The brief for a date, if written. */
  brief(date: string): BriefData {
    const path = briefFile(date)
    const text = this.read(path)
    const sections: { title: string; body: string }[] = []
    if (text) {
      const parts = text.split(/^##\s+/m).slice(1)
      for (const part of parts) {
        const nl = part.indexOf('\n')
        const title = (nl < 0 ? part : part.slice(0, nl)).replace(/^\d+\.\s*/, '').trim()
        sections.push({ title, body: nl < 0 ? '' : part.slice(nl + 1).trim() })
      }
    }
    return { date, codex: text ? { path, sections } : null }
  }

  writeBrief(date: string, markdown: string, source: string) {
    const at = new Date().toTimeString().slice(0, 5)
    this.write(briefFile(date), `# Daily Brief ${date}\n\nWritten by ${source} at ${at}.\n\n${markdown}\n`, `daily brief ${date}`)
  }

  /** Missing framework files (vault/framework.ts picks them; never an existing file). One commit. */
  writeFramework(files: { path: string; text: string }[], message: string) {
    for (const f of files) this.write(f.path, f.text, message)
  }

  // --- results posted by outside tools --------------------------------------
  /** Every result file, newest first. */
  results(): ResultItem[] {
    const root = this.abs(AGENT_OUTPUT_DIR)
    if (!existsSync(root)) return []
    const out: ResultItem[] = []
    for (const d of readdirSync(root, { withFileTypes: true })) {
      if (!d.isDirectory()) continue
      for (const f of readdirSync(join(root, d.name))) {
        if (!f.endsWith('.md')) continue
        const rel = `${AGENT_OUTPUT_DIR}/${d.name}/${f}`
        const r = parseResult(rel, readFileSync(join(root, d.name, f), 'utf8'))
        if (r) out.push(r)
      }
    }
    return out.sort((a, b) => b.created.localeCompare(a.created))
  }

  /** Writes a new result file; a taken name gets a number. Returns the path. */
  addResult(folder: string, name: string, result: Omit<ResultItem, 'path'>): string {
    let rel = `${AGENT_OUTPUT_DIR}/${folder}/${name}.md`
    for (let n = 2; existsSync(this.abs(rel)); n++) rel = `${AGENT_OUTPUT_DIR}/${folder}/${name}-${n}.md`
    this.write(rel, serializeResult(result), `result from ${result.source}: "${result.title}"`)
    return rel
  }

  patchResult(rel: string, patch: Parameters<typeof patchResult>[1]) {
    if (!rel.startsWith(`${AGENT_OUTPUT_DIR}/`)) throw new Error('Not a result file.')
    this.update(rel, (t) => patchResult(t, patch), 'update result')
  }

  // --- docs ----------------------------------------------------------------
  listDocs(): DocInfo[] {
    const out: DocInfo[] = []
    for (const [dir, group] of DOC_GROUPS) {
      const abs = this.abs(dir)
      if (!existsSync(abs)) continue
      for (const f of readdirSync(abs).sort()) {
        if (!f.endsWith('.md')) continue
        const rel = `${dir}/${f}`
        const text = readFileSync(join(abs, f), 'utf8')
        const title = text.match(/^#\s+(.+)$/m)?.[1]?.trim() ?? basename(f, '.md')
        out.push({ path: rel, title, group })
      }
    }
    return out
  }

  readDoc(rel: string): DocContent {
    if (!rel.endsWith('.md')) throw new Error('Only Markdown files can be opened.')
    const content = this.read(rel)
    if (content === null) throw new Error(`${rel} not found.`)
    return { path: rel, content, hash: sha(content) }
  }

  writeDoc(rel: string, content: string, baseHash: string): DocContent {
    const current = this.read(rel)
    if (current !== null && sha(current) !== baseHash) {
      const err = new Error('This file changed on disk since you opened it. Reload to see the latest version.')
      err.name = 'Conflict'
      throw err
    }
    const stamped = stampLastUpdated(content, new Date())
    this.write(rel, stamped, `edit ${rel}`)
    return { path: rel, content: stamped, hash: sha(stamped) }
  }

  // --- watching ------------------------------------------------------------
  startWatching() {
    this.watcher = watch(this.root, {
      ignored: (p) => /(^|\/)(\.git|node_modules|\.DS_Store|\.obsidian)(\/|$)/.test(p),
      ignoreInitial: true,
      awaitWriteFinish: { stabilityThreshold: 150, pollInterval: 50 }
    })
    this.watcher.on('all', (_ev, path) => {
      if (!path.endsWith('.md')) return
      const own = this.ownWrites.get(path)
      if (own !== undefined) {
        this.ownWrites.delete(path)
        if (existsSync(path) && readFileSync(path, 'utf8') === own) return
      }
      if (this.changeTimer) clearTimeout(this.changeTimer)
      this.changeTimer = setTimeout(this.onChange, 200)
    })
  }

  async close() {
    await this.watcher?.close()
    await this.git.flush()
  }
}
