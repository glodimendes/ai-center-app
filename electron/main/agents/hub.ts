// Agent runs of the app: starts a run, answers its MCP calls (token + allowlist), keeps the run records.
// The enforcement is in SessionStore; this file wires it to the mail broker, the feed and the runner. No Electron imports.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { AgentRun } from '@shared/agents'
import { getRole, type Role } from '@shared/roles'
import { CONTEXT_MODELS } from '../ai/engines/models'
import { resolveBinary } from '../ai/engines/process'
import type { Handle } from '../mcp/bridge'
import { SessionMail, type MailSource } from '../mail/broker'
import { InitFailed, buildClaudeArgs, runClaude as launchClaude } from './runner'
import { SESSION_ONLY_TOOLS, SessionStore, type Session } from './sessions'
import { stripArgs, stripUrls } from './urls'

export const RUN_TIMEOUT_MS = 5 * 60_000
const KEEP = 8

export interface HubDeps {
  dataDir: string
  /** The app's own binary and MCP server script: what the temp MCP config starts. */
  binary: string
  script: string
  /** The outside-tool handler (the feed): post_result and propose_task go through it after URL stripping. */
  feed: Handle
  /** Null when no mailbox is connected. */
  mailSource: () => MailSource | null
  changed: () => void
  /** Overridable for tests. */
  launch?: typeof launchClaude
  claudeBinary?: () => Promise<string>
}

export class AgentHub {
  readonly sessions = new SessionStore()
  private mail = new Map<string, SessionMail>()
  private runs: AgentRun[] = []
  private active: { runId: string; cancel: () => void } | null = null

  constructor(private deps: HubDeps) {
    this.runs = this.loadRecent()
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
    return readdirSync(this.dir)
      .filter((f) => f.endsWith('.json'))
      .flatMap((f) => {
        try {
          const r = JSON.parse(readFileSync(join(this.dir, f), 'utf8')) as AgentRun
          // A run that was going when the app quit did not finish.
          return [r.status === 'starting' || r.status === 'running' ? { ...r, status: 'failed' as const, reason: 'The app closed during the run.' } : r]
        } catch {
          return []
        }
      })
      .sort((a, b) => b.startedAt.localeCompare(a.startedAt))
      .slice(0, KEEP)
  }

  recent(): AgentRun[] {
    return this.runs
  }

  private save(run: AgentRun) {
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
    if (tool === 'mail_list') return this.mail.get(s.runId)!.list()
    if (tool === 'mail_get') {
      const id = String((args as { id?: unknown } | null)?.id ?? '')
      const call = s.calls.at(-1)
      if (call) call.detail = id.slice(0, 60)
      return this.mail.get(s.runId)!.get(id)
    }
    // post_result and propose_task: no live links, and the source is the role, whatever the model wrote.
    return this.deps.feed(tool, { ...stripArgs(args), source: `ai-center/${s.roleId}`, ...(tool === 'post_result' ? { kind: 'email' } : {}) }, now)
  }

  /** Starts a run in the background; the id returns at once and the state changes arrive through `changed`. */
  start(roleId: string): string {
    const role = getRole(roleId)
    if (!role) throw new Error('Unknown role.')
    if (this.active) throw new Error('A run is already going. Cancel it or wait.')
    const source = role.mail ? this.deps.mailSource() : null
    if (role.mail && !source) throw new Error('No mailbox connected.')
    const session = this.sessions.create(role, RUN_TIMEOUT_MS + 60_000)
    if (source) this.mail.set(session.runId, new SessionMail(source))
    const run: AgentRun = { id: session.runId, role: role.id, label: role.label, status: 'starting', startedAt: new Date().toISOString(), calls: session.calls }
    this.runs = [run, ...this.runs].slice(0, KEEP)
    this.active = { runId: run.id, cancel: () => {} }
    // The record is best effort: a folder that can't be written must not leave a run half started.
    try {
      this.save(run)
    } catch (err) {
      console.error('[agents] saving the run record:', (err as Error).message)
    }
    this.deps.changed()
    void this.execute(run, session, role)
    return run.id
  }

  cancel(runId: string) {
    if (this.active?.runId === runId) this.active.cancel()
  }

  /** Stops a run that is going (the app is quitting). */
  stopAll() {
    this.active?.cancel()
  }

  private async execute(run: AgentRun, session: Session, role: Role) {
    let tmp: string | undefined
    try {
      tmp = mkdtempSync(join(tmpdir(), 'ai-center-run-'))
      const config = join(tmp, 'mcp.json')
      const server = { command: '/usr/bin/env', args: ['ELECTRON_RUN_AS_NODE=1', `AI_CENTER_DATA=${this.deps.dataDir}`, `AI_CENTER_SESSION=${session.token}`, this.deps.binary, this.deps.script] }
      writeFileSync(config, JSON.stringify({ mcpServers: { 'ai-center': server } }), { mode: 0o600 })
      const model = CONTEXT_MODELS.claude
      const args = buildClaudeArgs({ role, model: model.model, effort: model.effort, mcpConfigPath: config, permissionMode: 'dontAsk' })
      const binary = await (this.deps.claudeBinary ?? (() => resolveBinary('claude')))()
      const cwd = join(tmp, 'work')
      mkdirSync(cwd)
      const handle = (this.deps.launch ?? launchClaude)({
        binary,
        args,
        prompt: role.prompt,
        cwd,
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
      this.active = { runId: run.id, cancel: handle.cancel }
      const end = await handle.done
      run.status = end.isError ? 'failed' : 'done'
      // What the model or the CLI wrote is shown in the panel: no live links there either.
      if (end.isError) run.reason = stripUrls(end.text.slice(0, 300))
      run.summary = stripUrls(end.text.split('\n').filter(Boolean).at(-1)?.slice(0, 300) ?? '') || undefined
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
      this.mail.delete(session.runId)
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
