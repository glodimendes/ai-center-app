// What the MCP tools do inside the app, and the feed they fill. No Electron imports.
import { randomUUID } from 'node:crypto'
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { NO_AREA } from '@shared/categories'
import { sourceKey } from '@shared/home'
import { dueDay, isOverdue } from '@shared/deadline'
import { LOGGED_PREFIX, type FeedState, type Proposal, type ResultStatus } from '@shared/feed'
import { PRIORITIES_FILE, PROJECTS_DIR, PROTOCOL_FILE, START_FILE } from '@shared/paths'
import { fmtDuration, isoDate, localISO } from '@shared/time'
import { currentZone, zoneOn } from '@shared/zones'
import type { AppState } from '@shared/api'
import type { VaultService } from '../vault/service'
import { vaultMap, readSection, searchVault } from './retrieval'
import { PROTOCOL_STEPS } from './protocol'

export interface FeedHost {
  dataDir: string
  vault: () => VaultService
  state: () => Promise<AppState>
  /** Resolves once nothing else (Update context) is writing to the vault. */
  idle: () => Promise<unknown>
  changed: () => void
}

const MAX_PENDING = 200

type Args = Record<string, unknown>

/** One line of plain text: what outside tools send can never add lines to a vault file. */
function line(args: Args, key: string, max = 300): string | undefined {
  const v = args[key]
  if (v === undefined || v === null || v === '') return undefined
  if (typeof v !== 'string') throw new Error(`${key} must be text.`)
  return v.replace(/\s+/g, ' ').trim().slice(0, max) || undefined
}

function need(args: Args, key: string, max?: number): string {
  const v = line(args, key, max)
  if (!v) throw new Error(`${key} is required.`)
  return v
}

const taskLine = (s: string) => s.replace(/^[-*+]\s+(\[[ xX/-]\]\s*)?/, '').trim()

function lines(args: Args, key: string, max: number): string[] {
  const v = args[key]
  if (v === undefined || v === null) return []
  if (!Array.isArray(v)) throw new Error(`${key} must be a list.`)
  return v.slice(0, max).map((x) => line({ x }, 'x', 500)).filter((x): x is string => Boolean(x))
}

const slug = (s: string, fallback: string) =>
  s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50) || fallback

export class FeedService {
  constructor(private host: FeedHost) {}

  // --- proposals (app data) --------------------------------------------------
  private get file() {
    return join(this.host.dataDir, 'proposals.json')
  }

  private all(): Proposal[] {
    if (!existsSync(this.file)) return []
    return JSON.parse(readFileSync(this.file, 'utf8')) as Proposal[]
  }

  private save(list: Proposal[]) {
    writeFileSync(this.file, JSON.stringify(list, null, 1), { mode: 0o600 })
    this.host.changed()
  }

  private mine() {
    const root = this.host.vault().root
    return this.all().filter((p) => p.vault === root)
  }

  feed(): FeedState {
    try {
      return { proposals: this.mine(), results: this.host.vault().results().filter((r) => r.status === 'new').slice(0, 50) }
    } catch (err) {
      console.error('[feed]', err)
      return { proposals: [], results: [] }
    }
  }

  /** Refs already proposed (pending, accepted or cleared), so a later run doesn't propose the same thing again. */
  private proposedRefs(): string[] {
    const f = join(this.host.dataDir, 'proposed-refs.json')
    return existsSync(f) ? (JSON.parse(readFileSync(f, 'utf8')) as string[]) : []
  }

  private rememberRef(key: string) {
    writeFileSync(join(this.host.dataDir, 'proposed-refs.json'), JSON.stringify([...this.proposedRefs(), key].slice(-2000)), { mode: 0o600 })
  }

  private take(id: string): Proposal {
    const p = this.all().find((x) => x.id === id)
    if (!p) throw new Error('That proposal is gone.')
    return p
  }

  /** The user's click: the (possibly edited) line goes into the todo file. */
  async accept(id: string, text: string, section: string[]) {
    this.take(id)
    const body = taskLine(need({ text }, 'text', 500))
    await this.host.idle()
    this.take(id)
    this.host.vault().addTask(section, body)
    this.dismiss(id)
  }

  dismiss(id: string) {
    this.save(this.all().filter((p) => p.id !== id))
  }

  async setResult(path: string, status: ResultStatus) {
    await this.host.idle()
    this.host.vault().patchResult(path, { status })
    this.host.changed()
  }

  /** The user's click on a follow-up task a result suggests. */
  async addSuggested(path: string, task: string, section: string[]) {
    await this.host.idle()
    const vault = this.host.vault()
    const result = vault.results().find((r) => r.path === path)
    if (!result?.tasks.includes(task)) throw new Error('That suggestion is gone.')
    vault.addTask(section, taskLine(task))
    vault.patchResult(path, { tasks: result.tasks.filter((t) => t !== task) })
    this.host.changed()
  }

  // --- tools -----------------------------------------------------------------
  call = async (tool: string, raw: unknown, now: Date): Promise<unknown> => {
    const args = (raw && typeof raw === 'object' ? raw : {}) as Args
    if (tool === 'vault_map') return vaultMap(this.host.vault().root, args)
    if (tool === 'read_section') return readSection(this.host.vault().root, args)
    if (tool === 'search_vault') return searchVault(this.host.vault().root, this.host.dataDir, args)
    if (tool === 'get_context') return this.context(line(args, 'project'))
    if (tool === 'get_today') return this.today(line(args, 'date') ?? isoDate(now))
    if (tool === 'list_tasks') return this.tasks(line(args, 'query'), Number(args.limit) || 100)
    if (tool !== 'propose_task' && tool !== 'post_result' && tool !== 'write_brief' && tool !== 'log_work') throw new Error(`Unknown tool ${tool}`)
    await this.host.idle()
    if (tool === 'propose_task') return this.propose(args, now)
    if (tool === 'post_result') return this.post(args, now)
    if (tool === 'write_brief') return this.brief(args, now)
    return this.logWork(args, now)
  }

  private context(project?: string) {
    const vault = this.host.vault()
    const dir = join(vault.root, PROJECTS_DIR)
    const projects = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.md') && f !== 'README.md').map((f) => f.slice(0, -3)) : []
    const want = project ? slug(project, '') : ''
    const match = want ? (projects.find((p) => slug(p, '') === want) ?? projects.find((p) => slug(p, '').includes(want))) : undefined
    const part = (title: string, text: string | null) => (text?.trim() ? `## ${title}\n\n${text.trim().slice(0, 6000)}` : '')
    return [
      `Vault: ${vault.root}\nAll paths below are relative to it. Today is ${isoDate(new Date())}.`,
      part(`Entry point (${START_FILE})`, vault.read(START_FILE)),
      part('Work protocol', vault.read(PROTOCOL_FILE) ?? PROTOCOL_STEPS),
      part(`Current priorities (${PRIORITIES_FILE})`, vault.read(PRIORITIES_FILE)),
      part('Project notes', projects.map((p) => `- ${PROJECTS_DIR}/${p}.md`).join('\n')),
      match ? part(`Project: ${PROJECTS_DIR}/${match}.md`, vault.read(`${PROJECTS_DIR}/${match}.md`)) : '',
      part('Todo headings (for propose_task)', vault.state().sections.map((s) => `- ${s.path.join(' › ')}`).join('\n'))
    ]
      .filter(Boolean)
      .join('\n\n')
  }

  async today(date: string, assistant = false, references = false) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('date must be YYYY-MM-DD.')
    const s = await this.host.state()
    const hidden = new Set(s.settings.hiddenCalendars ?? [])
    const byId = new Map(s.vault.tasks.map((t) => [t.id, t]))
    const open = s.vault.tasks.filter((t) => !t.done && t.due && !t.dueFromParent)
    const brief = (t: (typeof open)[number]) => ({ id: t.id, title: t.title, heading: t.section.join(' › '), due: t.due, dueZone: t.dueZone, endsHere: t.dueEnd })
    const late = (t: (typeof open)[number]) => dueDay(t) < date || (date === isoDate(new Date()) && isOverdue(t))
    return {
      date,
      ...(zoneOn(date) !== currentZone() ? { timeZone: zoneOn(date) } : {}),
      events: s.events.filter((e) => !hidden.has(e.calendarName) && !e.plannerBlockId && e.start.slice(0, 10) === date).map((e) => ({ ...(references ? { id: e.id } : {}), title: e.title, start: e.start, end: e.end, allDay: e.allDay, calendar: e.calendarName })),
      blocks: s.plan.blocks.filter((b) => b.start.slice(0, 10) === date).map((b) => ({ title: b.title, kind: b.kind, start: b.start, end: b.end, tasks: b.chunks.map((c) => byId.get(c.taskId)?.title ?? c.taskId) })),
      ...(assistant ? {
        feed: {
          proposals: s.feed.proposals.slice(0, 20).map(({ text }) => text),
          results: s.feed.results.slice(0, 20).map(({ title, summary }) => ({ title, summary: summary.slice(0, 500) }))
        },
        logged: Object.values(s.vault.weeks).flatMap((week) => week.log)
          .filter((entry) => entry.start.slice(0, 10) === date && entry.status !== 'skipped' && entry.actualMin > 0)
          .map(({ title, start, actualMin }) => ({ title, start, actualMin }))
      } : {}),
      overdue: open.filter(late).map(brief),
      due: open.filter((t) => dueDay(t) === date && !late(t)).map(brief)
    }
  }

  private tasks(query: string | undefined, limit: number) {
    const words = query?.toLowerCase().split(' ') ?? []
    const open = this.host.vault().state().tasks.filter((t) => !t.done)
    const hit = open.filter((t) => words.every((w) => `${t.section.join(' ')} ${t.title}`.toLowerCase().includes(w)))
    return {
      total: hit.length,
      tasks: hit.slice(0, Math.min(500, Math.max(1, limit))).map((t) => ({ id: t.id, title: t.title, heading: t.section.join(' › '), due: t.due, estimateMin: t.estimateMin, priority: t.priority }))
    }
  }

  private propose(args: Args, now: Date) {
    const source = need(args, 'source', 60)
    const due = line(args, 'due')
    if (due && !/^\d{4}-\d{2}-\d{2}$/.test(due)) throw new Error('due must be YYYY-MM-DD.')
    const estimate = line(args, 'estimate')?.replace(/^~/, '').replace(/ /g, '')
    if (estimate && !/^(\d+(\.\d+)?[hm]|\d+h\d+m)$/.test(estimate)) throw new Error('estimate must look like 45m or 2h.')
    const text = [taskLine(need(args, 'text', 400)), estimate && `~${estimate}`, due && `due:${due}`].filter(Boolean).join(' ')
    // Like a result's ref: a source proposes each ref once, even after the user accepted or cleared it.
    const ref = line(args, 'ref', 200)
    const refKey = ref ? `${sourceKey(source)}|${ref}` : undefined
    if (refKey && this.proposedRefs().includes(refKey)) return 'Already proposed: the user has it or has handled it.'
    const all = this.all()
    const root = this.host.vault().root
    const same = all.find((p) => p.vault === root && p.source === source && p.text === text)
    if (same) return 'Already waiting for the user.'
    if (all.length >= MAX_PENDING) throw new Error('Too many proposals are waiting. The user has to clear some first.')
    this.save([...all, { id: randomUUID(), vault: root, source, text, heading: line(args, 'heading'), note: line(args, 'note'), link: line(args, 'link', 1000), createdAt: localISO(now) }])
    if (refKey) this.rememberRef(refKey)
    return 'Proposed. It is not a task until the user accepts it in AI Center.'
  }

  private post(args: Args, now: Date) {
    const source = need(args, 'source', 60)
    const title = need(args, 'title', 150)
    const summary = typeof args.summary === 'string' ? args.summary.trim() : ''
    if (!summary) throw new Error('summary is required.')
    if (summary.length > 20_000) throw new Error('summary is too long (20000 characters at most). Put the long text in a file and list it in files.')
    const ref = line(args, 'ref', 200)
    if (ref && this.host.vault().results().some((r) => r.ref === ref && sourceKey(r.source) === sourceKey(source))) return 'Already posted: the user has it or has cleared it.'
    const path = this.host.vault().addResult(slug(source, 'tool'), `${isoDate(now)}-${slug(title, 'result')}`, {
      source,
      title,
      summary,
      kind: line(args, 'kind', 30),
      ref,
      status: 'new',
      created: localISO(now),
      files: lines(args, 'files', 30),
      tasks: lines(args, 'suggested_tasks', 20).map(taskLine)
    })
    this.host.changed()
    return `Posted to the AI Center feed (${path}).`
  }

  /** The brief file is the app's own, so a day's brief is replaced whole; git keeps the earlier one. */
  private brief(args: Args, now: Date) {
    const source = need(args, 'source', 60)
    const date = line(args, 'date') ?? isoDate(now)
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('date must be YYYY-MM-DD.')
    const markdown = typeof args.markdown === 'string' ? args.markdown.replace(/\r\n/g, '\n').replace(/^\s*# .*\n/, '').trim() : ''
    if (!/^## \S/m.test(markdown)) throw new Error('markdown must have at least one "## " section.')
    if (markdown.length > 20_000) throw new Error('markdown is too long (20000 characters at most).')
    this.host.vault().writeBrief(date, markdown, source)
    this.host.changed()
    return `Wrote the brief for ${date}.`
  }

  private logWork(args: Args, now: Date) {
    const source = need(args, 'source', 60)
    const title = need(args, 'title', 150)
    const minutes = Math.round(Number(args.minutes))
    if (!(minutes >= 1 && minutes <= 720)) throw new Error('minutes must be between 1 and 720.')
    const given = line(args, 'start')
    if (given && !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(given)) throw new Error('start must be YYYY-MM-DDTHH:mm.')
    const end = Math.floor(now.getTime() / 300_000) * 300_000
    const begin = given ? new Date(given) : new Date(end - minutes * 60_000)
    if (Number.isNaN(begin.getTime()) || begin > now) throw new Error('start must be a time that has already passed.')
    const vault = this.host.vault()
    const taskId = line(args, 'task_id', 1000)
    const task = taskId ? vault.state().tasks.find((t) => t.id === taskId) : undefined
    if (taskId && !task) throw new Error('No task with that id. Use list_tasks, or leave task_id out.')
    const area = line(args, 'area')?.toLowerCase()
    const category = task?.category ?? vault.preferences.categories.find((c) => c.key.toLowerCase() === area || c.label.toLowerCase() === area)?.key ?? NO_AREA
    const start = localISO(begin)
    const taskIds = task ? [task.id] : []
    const blockId = `${LOGGED_PREFIX}${slug(source, 'tool')}:${begin.getTime()}`
    const note = [line(args, 'note'), `via ${source}`].filter(Boolean).join(' · ')
    // The pin gives the entry its place on the day; the same source and start replace an earlier report.
    vault.logBlock(
      { blockId, date: isoDate(begin), category, title, start, plannedMin: minutes, actualMin: minutes, status: 'done', note, taskIds },
      { blockId, category, title, start, end: localISO(new Date(begin.getTime() + minutes * 60_000)), taskIds }
    )
    this.host.changed()
    return `Logged ${fmtDuration(minutes)} from ${start.slice(0, 16).replace('T', ' ')}.`
  }
}
