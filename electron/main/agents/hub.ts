// Agent runs of the app: starts a run, answers its MCP calls (token + allowlist), keeps the run records.
// The enforcement is in SessionStore; this file wires it to the mail broker, the feed and the runner. No Electron imports.
import { randomUUID } from 'node:crypto'
import { existsSync, linkSync, mkdirSync, renameSync, unlinkSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { localISO } from '@shared/time'
import type { AgentRun } from '@shared/agents'
import { CHAT_ROLE, RED_TEAM_ROLE, RED_TEAM_ROLE_ID, assistantRole, getRole, type Role } from '@shared/roles'
import { CONTEXT_MODELS } from '../ai/engines/models'
import { resolveBinary } from '../ai/engines/process'
import type { Handle } from '../mcp/bridge'
import { MailRefused, SessionMail, type MailSource } from '../mail/broker'
import { lockHeld, type Lock, type AssistantSlot } from '@shared/schedule'
import { agentClaudeDir, agentEnv, ensureAgentClaudeDir, isSignedIn } from './login'
import { InitFailed, buildClaudeArgs, runClaude as launchClaude } from './runner'
import { SESSION_ONLY_TOOLS, SessionStore, type Session } from './sessions'
import { stripArgs, stripUrls } from './urls'

export const RUN_TIMEOUT_MS = 5 * 60_000
const KEEP = 8
const GMAIL_PREFETCH_NOTE = 'Gmail could not be reached or signed in. Try again later, or reconnect Google in Settings → Mail.'

const gmailNotes = [
  'Reconnect Google in Settings → Mail to grant all required permissions.',
  'Google sign-in could not be refreshed. Reconnect Google in Settings → Mail.',
  'Google sign-in expired. Reconnect Google in Settings → Mail.',
  'Gmail sign-in changed during triage. Start triage again.',
  'Gmail could not be reached. Try again later.'
]

function gmailNote(error: unknown) {
  return gmailNotes.find((note) => error instanceof Error && error.message === note) ?? GMAIL_PREFETCH_NOTE
}

const STATUSES = ['starting', 'running', 'done', 'failed', 'cancelled', 'skipped']
const optStr = (v: unknown) => v === undefined || typeof v === 'string'
const strList = (v: unknown) => v === undefined || (Array.isArray(v) && v.every((s) => typeof s === 'string'))

/** A saved run record is read back only if every field the renderer shows has the right type (a damaged file must not crash Home). */
export function validRun(r: unknown): r is AgentRun {
  if (!r || typeof r !== 'object') return false
  const x = r as Record<string, unknown>
  const wrap = x.wrapUp as Record<string, unknown> | undefined
  return typeof x.id === 'string' && typeof x.role === 'string' && optStr(x.label) && STATUSES.includes(x.status as string) && typeof x.startedAt === 'string'
    && optStr(x.endedAt) && optStr(x.reason) && optStr(x.summary) && optStr(x.note) && strList(x.tools) && strList(x.plugins) && strList(x.limits)
    && (wrap === undefined || (!!wrap && typeof wrap === 'object' && typeof wrap.text === 'string' && typeof wrap.scope === 'string'))
    && Array.isArray(x.calls) && x.calls.every((c) => !!c && typeof c === 'object' && typeof (c as Record<string, unknown>).tool === 'string' && typeof (c as Record<string, unknown>).allowed === 'boolean'
      && typeof (c as Record<string, unknown>).at === 'string' && optStr((c as Record<string, unknown>).reason) && optStr((c as Record<string, unknown>).detail))
}

function keepRuns(runs: AgentRun[]) {
  return runs.filter((run, index) => index < KEEP || run.wrapUp)
}

function withoutMail(role: Role): Role {
  return { ...role, mail: false, tools: role.tools.filter((tool) => !['mail_list', 'mail_get', 'propose_mail_draft', 'post_result'].includes(tool) && (role.id === 'chat' || tool !== 'propose_task')) }
}

export interface HubDeps {
  proposeCalendarBundle?: (changes: unknown, source?: 'Chat') => Promise<{ id: string }>
  calendarTargets?: () => unknown
  proposeMailDraft?: (draft: import('@shared/mail-drafts').MailDraft) => boolean | Promise<boolean>
  dataDir: string
  /** The app's own binary and MCP server script: what the temp MCP config starts. */
  binary: string
  script: string
  notifyTriage?: (category: 'replies' | 'projects', path: string, now: Date) => void
  /** The outside-tool handler (the feed): post_result and propose_task go through it after URL stripping. */
  feed: Handle
  /** The mailbox for a role: a made-up one, or a Gmail snapshot (then a promise). Null when none is connected. */
  mailSource: (roleId: string) => MailSource | null | Promise<MailSource>
  /** What is missing before a run on this source may start (connection, the training checkbox), or null. */
  mailGate?: (roleId: string) => string | null
  assistantScope?: () => string
  chatContext?: (date: string) => Promise<unknown>
  assistantContext?: (now: Date) => Promise<unknown>
  changed: () => void
  /** Overridable for tests. */
  launch?: typeof launchClaude
  claudeBinary?: () => Promise<string>
  /** Is there a login in the agents' own Claude folder? Defaults to the real check. */
  signedIn?: () => boolean
  /** Offers the test-only red-team role. False unless the controller sets it (unpackaged app and an explicit flag). */
  redTeam?: boolean
}

export class AgentHub {
  readonly sessions = new SessionStore()
  private assistantScopes = new Map<string, string>()
  private briefsWritten = new Set<string>()
  private mail = new Map<string, SessionMail>()
  private chatMail = new Map<string, Promise<SessionMail>>()
  chatRun?: AgentRun
  private runs: AgentRun[] = []
  private active: { runId: string; cancel: () => void } | null = null

  constructor(private deps: HubDeps) {
    this.runs = this.loadRecent()
  }

  /** One run per role at a time, across a crash: a lock file with the process id, stale after the run timeout. */
  private lockFile(roleId: string) {
    return join(this.deps.dataDir, 'agent-locks', `${roleId}.json`)
  }

  private owners = new Map<string, string>()

  /**
   * Creates the lock file exclusively (`wx`), so two starts can't both win. A stale lock (dead process or past the timeout) is moved
   * aside by rename, which only one starter can do, and checked to be the stale one we read before the exclusive create is tried again.
   */
  private takeLock(roleId: string) {
    const file = this.lockFile(roleId)
    const alive = (pid: number) => { try { process.kill(pid, 0); return true } catch (e) { return (e as NodeJS.ErrnoException).code === 'EPERM' } }
    const owner = randomUUID()
    mkdirSync(join(this.deps.dataDir, 'agent-locks'), { recursive: true })
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        writeFileSync(file, JSON.stringify({ pid: process.pid, startedAt: Date.now(), owner } satisfies Lock), { flag: 'wx' })
        this.owners.set(roleId, owner)
        return
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e
      }
      let text = ''
      try { text = readFileSync(file, 'utf8') } catch { continue /* released meanwhile: try the create again */ }
      let held: Lock | null = null
      try { held = JSON.parse(text) as Lock } catch { /* unreadable: treated as stale */ }
      if (lockHeld(held, Date.now(), RUN_TIMEOUT_MS + 60_000, alive)) throw new Error('This role is already running.')
      const aside = `${file}.stale-${owner}`
      try { renameSync(file, aside) } catch { continue /* someone else replaced it first */ }
      let moved = ''
      try { moved = readFileSync(aside, 'utf8') } catch { /* gone */ }
      if (moved !== text) {
        // What was moved is not the stale lock we read: put it back if the path is still free, and give way.
        try { linkSync(aside, file) } catch { /* taken again already */ }
        try { unlinkSync(aside) } catch { /* ignore */ }
        throw new Error('This role is already running.')
      }
      try { unlinkSync(aside) } catch { /* ignore */ }
    }
    throw new Error('This role is already running.')
  }

  /** Only the lock this hub created is removed: a successor's stays. */
  private dropLock(roleId: string) {
    const owner = this.owners.get(roleId)
    this.owners.delete(roleId)
    if (!owner) return
    try {
      if ((JSON.parse(readFileSync(this.lockFile(roleId), 'utf8')) as Lock).owner === owner) unlinkSync(this.lockFile(roleId))
    } catch { /* already gone */ }
  }

  get claudeDir() {
    return agentClaudeDir(this.deps.dataDir)
  }

  private get dir() {
    return join(this.deps.dataDir, 'agent-runs')
  }

  private loadRecent(): AgentRun[] {
    try {
      return this.readRecent()
    } catch (err) {
      console.error('[agents] reading earlier runs:', (err as Error).message)
      return []
    }
  }

  private readRecent(): AgentRun[] {
    if (!existsSync(this.dir)) return []
    return keepRuns(readdirSync(this.dir)
      .filter((f) => f.endsWith('.json'))
      .flatMap((f) => this.loadRun(f))
      .sort((a, b) => b.startedAt.localeCompare(a.startedAt)))
  }

  /** The only way a run record is read: a damaged one is skipped, so it can't break the state the app is built from. */
  private loadRun(file: string): AgentRun[] {
    try {
      const r = JSON.parse(readFileSync(join(this.dir, file), 'utf8')) as AgentRun
      if (!validRun(r)) return []
      // A run that was going when the app quit did not finish.
      return [r.status === 'starting' || r.status === 'running' ? { ...r, status: 'failed' as const, reason: 'The app closed during the run.' } : r]
    } catch {
      return []
    }
  }

  recent(include: string[] = []): AgentRun[] {
    const earlier = include.flatMap((id) => !/^[0-9a-f-]{36}$/.test(id) || this.runs.some((run) => run.id === id) ? [] : this.loadRun(`${id}.json`))
    return [...this.runs, ...earlier]
  }

  private save(run: AgentRun) {
    if (run.role === CHAT_ROLE.id) return
    mkdirSync(this.dir, { recursive: true, mode: 0o700 })
    writeFileSync(join(this.dir, `${run.id}.json`), JSON.stringify(run, null, 1), { mode: 0o600 })
  }

  /** Every MCP call reaches the app here. Without a token it is an outside tool and nothing changes; with one, the role decides. */
  dispatch: Handle = async (tool, args, now, token) => {
    if (!token) {
      if (SESSION_ONLY_TOOLS.includes(tool) || tool === '__tools') throw new Error(`Unknown tool ${tool}`)
      return this.deps.feed(tool, args, now)
    }
    if (tool === '__tools') {
      const s = this.sessions.alive(token)
      if (!s) throw new Error('This session is not open.')
      return s.tools
    }
    const auth = this.sessions.authorize(token, tool, now.getTime())
    this.deps.changed()
    if (!auth.ok) throw new Error(`Not allowed: ${auth.reason}`)
    const s = auth.session
    // This request's entry in the call log, taken before anything else can add one.
    const logged = s.calls.at(-1)
    const brokered = <T>(read: () => T): T => {
      try {
        return read()
      } catch (err) {
        if (logged && err instanceof MailRefused) {
          Object.assign(logged, { allowed: false, reason: err.message })
          this.deps.changed()
        }
        throw err
      }
    }
    const scope = this.assistantScopes.get(s.runId)
    if (scope && scope !== this.deps.assistantScope?.()) throw new Error('The vault changed during the run.')
    if (['assistant', 'chat'].includes(s.roleId) && tool === 'calendar_targets') return this.deps.calendarTargets?.()
    if (['assistant', 'chat'].includes(s.roleId) && tool === 'propose_calendar_bundle') {
      const result = await this.deps.proposeCalendarBundle?.((args as { changes?: unknown } | null)?.changes, s.roleId === 'chat' ? 'Chat' : undefined)
      this.deps.changed()
      return result
    }
    if (tool === 'mail_list') {
      if (s.roleId === CHAT_ROLE.id) {
        let pending = this.chatMail.get(s.runId)
        if (!pending) {
          pending = this.loadChatMail()
          this.chatMail.set(s.runId, pending)
        }
        const mailbox = await pending
        if (!this.sessions.alive(token)) throw new Error('This session is not open.')
        if (scope && scope !== this.deps.assistantScope?.()) throw new Error('The vault changed during the run.')
        this.mail.set(s.runId, mailbox)
      }
      return brokered(() => this.mail.get(s.runId)!.list())
    }
    if (tool === 'propose_mail_draft') {
      const { id, body } = (args ?? {}) as { id?: unknown; body?: unknown }
      const mailbox = this.mail.get(s.runId)
      if (!mailbox?.account || !this.deps.proposeMailDraft) throw new Error('No Gmail mailbox for this draft.')
      if (typeof id !== 'string' || typeof body !== 'string' || !body.trim() || body.length > 20_000) throw new Error('Provide a message id and reply body.')
      const mail = brokered(() => mailbox.get(id))
      const to = (mail.from.trim().match(/<([^<>]+)>$/)?.[1] ?? mail.from).trim()
      const subject = /^re:/i.test(mail.subject) ? mail.subject : `Re: ${mail.subject}`
      // Tell the model the truth, so it never claims a draft the user won't see.
      if (!await this.deps.proposeMailDraft({ id, account: mailbox.account, to, subject, body: stripUrls(body), source: s.roleId === 'chat' ? 'Chat' : undefined })) return { proposed: false, reason: 'This email already has a reply draft (pending or already handled). Tell the user; nothing new was proposed.' }
      this.deps.changed()
      return { proposed: true }
    }
    if (tool === 'mail_get') {
      const id = String((args as { id?: unknown } | null)?.id ?? '')
      const mailbox = this.mail.get(s.runId)
      const mail = brokered(() => {
        if (!mailbox) throw new MailRefused('Call mail_list first.')
        return mailbox.get(id)
      })
      if (logged) logged.detail = mail.id
      return mail
    }
    if (s.roleId === 'assistant' && tool === 'get_today') return this.deps.assistantContext?.(now)
    if (s.roleId === 'chat' && tool === 'get_today' && this.deps.chatContext) {
      const date = (args as { date?: unknown } | null)?.date
      if (typeof date === 'string') return this.deps.chatContext(date)
      return this.deps.chatContext(localISO(now).slice(0, 10))
    }
    const clean = stripArgs(args)
    if (scope && tool === 'write_brief') {
      if (typeof clean.markdown === 'string') clean.markdown = stripUrls(clean.markdown)
      clean.date = undefined
    }
    const result = await this.deps.feed(tool, {
      ...clean,
      source: s.roleId === 'chat' ? 'Chat' : `ai-center/${scope && tool !== 'write_brief' ? 'mail-triage' : s.roleId}`,
      ...(tool === 'post_result' ? { kind: 'email' } : {})
    }, now)
    const category = clean.notification_category
    if (tool === 'post_result' && (scope || s.roleId === 'mail-triage') && (category === 'replies' || category === 'projects')) {
      const path = typeof result === 'string' ? result.match(/^Posted to the AI Center feed \((.+)\)\.$/)?.[1] : undefined
      if (path) this.deps.notifyTriage?.(category, path, now)
    }
    if (scope && tool === 'write_brief') this.briefsWritten.add(s.runId)
    return result
  }

  private async loadChatMail(): Promise<SessionMail> {
    const gate = this.deps.mailGate?.(CHAT_ROLE.id)
    if (gate) throw new Error(gate)
    let source: MailSource | null
    try {
      source = await this.deps.mailSource(CHAT_ROLE.id)
    } catch (err) {
      throw new Error(gmailNote(err))
    }
    if (!source) throw new Error('No mailbox connected.')
    return new SessionMail(source)
  }

  /** Starts a run in the background; the id returns at once and the state changes arrive through `changed`. */
  start(roleId: string, assistant?: { slot: AssistantSlot; scope: string }, chat?: string): string {
    let role = roleId === CHAT_ROLE.id && chat ? { ...CHAT_ROLE, prompt: CHAT_ROLE.prompt + '\n\n' + chat } : assistant ? assistantRole(assistant.slot) : roleId === RED_TEAM_ROLE_ID && this.deps.redTeam ? RED_TEAM_ROLE : getRole(roleId)
    if (!role) throw new Error('Unknown role.')
    if (this.active) throw new Error('A run is already going. Cancel it or wait.')
    if (!(this.deps.signedIn ?? (() => isSignedIn(this.claudeDir)))()) throw new Error('Sign in first: the agents use their own Claude login (Sign in to Claude for agents).')
    const eagerMail = role.mail && role.id !== CHAT_ROLE.id
    const gate = eagerMail ? this.deps.mailGate?.(role.id) : null
    this.takeLock(role.id)
    let source: ReturnType<HubDeps['mailSource']> = null
    let mailNote = gate ?? undefined
    try {
      source = eagerMail && !gate ? this.deps.mailSource(role.id) : null
    } catch (err) {
      if (!assistant) {
        this.dropLock(role.id)
        throw err
      }
      mailNote = gmailNote(err)
    }
    if (eagerMail && !source) {
      mailNote ??= 'No mailbox connected.'
      if (!assistant) {
        this.dropLock(role.id)
        throw new Error(mailNote)
      }
      role = withoutMail(role)
    }
    if (role.id === CHAT_ROLE.id && !this.deps.proposeMailDraft) {
      role = { ...role, tools: role.tools.filter((tool) => tool !== 'propose_mail_draft') }
    }
    if (role.id !== CHAT_ROLE.id && source instanceof Promise && this.deps.proposeMailDraft) role = { ...role, tools: [...role.tools, 'propose_mail_draft'] }
    if (assistant && this.deps.proposeCalendarBundle && this.deps.calendarTargets) {
      role = { ...role, tools: [...role.tools, 'calendar_targets', 'propose_calendar_bundle'] }
    }
    const session = this.sessions.create(role, RUN_TIMEOUT_MS + 60_000)
    if (role.id === CHAT_ROLE.id && this.deps.assistantScope) this.assistantScopes.set(session.runId, this.deps.assistantScope())
    if (assistant) this.assistantScopes.set(session.runId, assistant.scope)
    if (source && !(source instanceof Promise)) this.mail.set(session.runId, new SessionMail(source))
    const run: AgentRun = { id: session.runId, role: role.id, label: role.label, status: 'starting', startedAt: new Date().toISOString(), calls: session.calls, note: mailNote, gmail: (source instanceof Promise || !!gate || (!!mailNote && mailNote !== 'No mailbox connected.')) || undefined }
    if (role.id === CHAT_ROLE.id) this.chatRun = run
    else this.runs = keepRuns([run, ...this.runs])
    let cancelled = false
    this.active = { runId: run.id, cancel: () => { cancelled = true; this.sessions.close(session.token) } }
    // The record is best effort: a folder that can't be written must not leave a run half started.
    try {
      this.save(run)
    } catch (err) {
      console.error('[agents] saving the run record:', (err as Error).message)
    }
    this.deps.changed()
    void this.execute(run, session, role, source instanceof Promise ? source : undefined, assistant, () => cancelled)
    return run.id
  }

  clearWrapUp(runId: string) {
    const run = this.recent([runId]).find((candidate) => candidate.id === runId)
    if (!run?.wrapUp) return
    const accepted = { ...run, wrapUp: undefined }
    this.save(accepted)
    this.runs = keepRuns(this.runs.map((candidate) => candidate === run ? accepted : candidate))
    this.deps.changed()
  }

  cancel(runId: string) {
    if (this.active?.runId === runId) this.active.cancel()
  }

  /** Stops a run that is going (the app is quitting). */
  stopAll() {
    this.active?.cancel()
  }

  private async execute(run: AgentRun, session: Session, role: Role, pending: Promise<MailSource> | undefined, assistant: { slot: AssistantSlot; scope: string } | undefined, cancelled: () => boolean) {
    let tmp: string | undefined
    try {
      // A snapshot is fetched before the CLI starts, so a failure here releases nothing.
      if (pending) {
        try {
          this.mail.set(session.runId, new SessionMail(await pending))
        } catch (err) {
          // Provider errors can contain credentials. Only show app-authored text.
          if (!assistant) throw new Error(gmailNote(err))
          run.note = gmailNote(err)
          role = withoutMail(role)
          session.tools = [...role.tools]
        }
      }
      if (assistant?.slot === 'afternoon' && run.note) {
        run.status = 'skipped'
        return
      }
      if (run.note) this.deps.changed()
      ensureAgentClaudeDir(this.claudeDir)
      tmp = mkdtempSync(join(tmpdir(), 'ai-center-run-'))
      const config = join(tmp, 'mcp.json')
      const server = { command: '/usr/bin/env', args: ['ELECTRON_RUN_AS_NODE=1', `AI_CENTER_DATA=${this.deps.dataDir}`, `AI_CENTER_SESSION=${session.token}`, this.deps.binary, this.deps.script] }
      writeFileSync(config, JSON.stringify({ mcpServers: { 'ai-center': server } }), { mode: 0o600 })
      const model = CONTEXT_MODELS.claude
      const args = buildClaudeArgs({ role, model: model.model, effort: model.effort, mcpConfigPath: config, permissionMode: 'dontAsk' })
      const binary = await (this.deps.claudeBinary ?? (() => resolveBinary('claude')))()
      if (cancelled()) throw new Error('Cancelled.')
      const cwd = join(tmp, 'work')
      mkdirSync(cwd)
      const handle = (this.deps.launch ?? launchClaude)({
        binary,
        args,
        prompt: role.prompt,
        cwd,
        env: agentEnv(this.claudeDir),
        role,
        timeoutMs: RUN_TIMEOUT_MS,
        onArmed: (check) => {
          this.sessions.arm(session.token)
          run.status = 'running'
          run.tools = check.tools
          run.plugins = check.plugins
          this.deps.changed()
        }
      })
      this.active = { runId: run.id, cancel: () => { this.sessions.close(session.token); handle.cancel() } }
      const end = await handle.done
      run.status = end.isError ? 'failed' : 'done'
      // What the model or the CLI wrote is shown in the panel: no live links there either.
      if (end.isError) run.reason = stripUrls(end.text.slice(0, 300))
      run.summary = role.id === CHAT_ROLE.id ? stripUrls(end.text.slice(0, 16_000)) : stripUrls(end.text.split('\n').filter(Boolean).at(-1)?.slice(0, 300) ?? '') || undefined
      if (!end.isError && assistant?.slot === 'afternoon') {
        const opened = new Set(run.calls.filter((call) => call.tool === 'mail_get' && call.detail).map((call) => call.detail))
        run.summary = `Opened ${opened.size} email${opened.size === 1 ? '' : 's'}.`
      }
      if (!end.isError && assistant?.slot === 'evening') {
        const text = stripUrls(end.text.slice(0, 4000)).trim()
        if (text) run.wrapUp = { text, scope: assistant.scope }
      }
      if (!end.isError && assistant?.slot === 'morning' && !this.briefsWritten.has(run.id)) {
        run.status = 'failed'
        run.reason = 'The assistant did not write a brief.'
      }
      run.usage = end.usage
      if (end.limits.length) run.limits = end.limits.map(stripUrls)
      // Tools outside the role that the model asked for: refused by the CLI, shown in the call log all the same.
      for (const tool of end.attempts) run.calls.push({ tool: stripUrls(tool), allowed: false, reason: "Not in this role's tool list (refused before it reached the app).", at: new Date().toISOString() })
    } catch (err) {
      const msg = (err as Error).message
      run.status = msg === 'Cancelled.' ? 'cancelled' : 'failed'
      run.reason = stripUrls(err instanceof InitFailed ? `Stopped before any mail was released: ${msg}` : msg)
    } finally {
      // First what must never be skipped: the session closes and the next run may start. Then the cleanup that can fail, each step guarded.
      this.sessions.close(session.token)
      this.dropLock(role.id)
      this.mail.delete(session.runId)
      this.chatMail.delete(session.runId)
      this.assistantScopes.delete(run.id)
      this.briefsWritten.delete(run.id)
      this.active = null
      run.endedAt = new Date().toISOString()
      const guard = (what: string, fn: () => void) => {
        try {
          fn()
        } catch (err) {
          console.error(`[agents] ${what}:`, (err as Error).message)
        }
      }
      if (tmp) guard('removing the temp folder', () => rmSync(tmp!, { recursive: true, force: true }))
      guard('saving the run record', () => this.save(run))
      guard('telling the app', () => this.deps.changed())
    }
  }
}
