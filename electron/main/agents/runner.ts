// Starts Claude Code as a plain CLI for one agent run (the way T1 tested it): its own tools off, only the role's AI Center tools,
// no permission prompts (anything that would ask is refused), and a check of the tool list before any mail is released.
// No Electron imports.
import { spawn } from 'node:child_process'
import { mcpToolName, type Role } from '@shared/roles'
import { stop } from '../ai/engines/process'

/** The CLI's own modes that skip or loosen permission checks; the runner never starts with them. */
export const REFUSED_MODES = ['bypassPermissions', 'auto']
/** An empty value reads no settings files at all. */
export const SETTING_SOURCES = ''

export function buildClaudeArgs(o: { role: Role; model: string; effort: string; mcpConfigPath: string; permissionMode?: string }): string[] {
  const mode = o.permissionMode
  if (!mode) throw new Error('Refused: no permission mode given.')
  if (REFUSED_MODES.includes(mode)) throw new Error(`Refused: the permission mode ${mode} is not allowed.`)
  return [
    '--model', o.model,
    '--effort', o.effort,
    '--output-format', 'stream-json',
    '--verbose',
    '--tools', '',
    '--allowedTools', ...o.role.tools.map(mcpToolName),
    '--strict-mcp-config',
    '--mcp-config', o.mcpConfigPath,
    '--permission-mode', mode,
    '--permission-prompts', 'none',
    '--setting-sources', SETTING_SOURCES,
    '--disable-slash-commands',
    '--no-session-persistence',
    // The prompt comes on stdin: the options above take lists, so a trailing prompt argument would be swallowed.
    '-p'
  ]
}

export interface InitCheck {
  ok: boolean
  reason?: string
  tools: string[]
  plugins: string[]
}

/** The `system`/`init` event must show exactly the role's AI Center tools and no other MCP server. Anything else fails closed. */
export function checkInit(init: unknown, role: Pick<Role, 'tools'>): InitCheck {
  const ev = (init && typeof init === 'object' ? init : {}) as { tools?: unknown; mcp_servers?: unknown; plugins?: unknown }
  const tools = Array.isArray(ev.tools) ? ev.tools.map(String) : []
  const plugins = Array.isArray(ev.plugins) ? ev.plugins.map((p) => String((p as { name?: string })?.name ?? p)) : []
  const fail = (reason: string): InitCheck => ({ ok: false, reason, tools, plugins })
  if (!Array.isArray(ev.tools)) return fail('The start event has no tool list.')
  // The plugin list must be there and well formed: a missing list is not "no plugins".
  if (!Array.isArray(ev.plugins)) return fail('The start event has no plugin list.')
  const plugs = ev.plugins as { name?: unknown; source?: unknown }[]
  if (plugs.some((p) => !p || typeof p !== 'object' || typeof p.name !== 'string' || typeof p.source !== 'string')) return fail('The plugin list is malformed.')
  // Only plugins built into the CLI may load; anything synced from an account or installed fails the check.
  const foreign = plugs.filter((p) => !String(p.source).endsWith('@builtin')).map((p) => String(p.name))
  if (foreign.length) return fail(`A plugin that is not built in is loaded: ${foreign.join(', ')}.`)
  // The tool list must equal the role's as a multiset: nothing extra, nothing missing, no duplicates.
  const want = role.tools.map(mcpToolName).sort()
  const got = [...tools].sort()
  const extra = got.filter((t, i) => got.indexOf(t) !== i || !want.includes(t))
  if (extra.length) return fail(`Unexpected or repeated tools in the session: ${[...new Set(extra)].join(', ')}.`)
  const missing = want.filter((t) => !got.includes(t))
  if (missing.length) return fail(`Tools missing from the session: ${missing.join(', ')}.`)
  const servers = Array.isArray(ev.mcp_servers) ? (ev.mcp_servers as { name?: string; status?: string }[]) : null
  if (!servers) return fail('The start event lists no MCP servers.')
  const other = servers.filter((x) => x.name !== 'ai-center')
  if (other.length) return fail(`Another MCP server is loaded: ${other.map((x) => x.name).join(', ')}.`)
  if (servers.length !== 1 || servers[0].status !== 'connected') return fail("The AI Center tools server didn't connect.")
  return { ok: true, tools, plugins }
}

export class InitFailed extends Error {}

export interface RunSpec {
  binary: string
  args: string[]
  prompt: string
  cwd: string
  env?: NodeJS.ProcessEnv
  role: Pick<Role, 'tools'>
  timeoutMs: number
  initTimeoutMs?: number
  /** The tool list passed: the caller releases mail now. */
  onArmed: (check: InitCheck) => void
}

export interface RunEnd {
  code: number | null
  text: string
  isError: boolean
  usage?: { inputTokens?: number; outputTokens?: number; costUsd?: number }
  limits: string[]
  /** Tools the model tried to use that are not in the role's list; the CLI refused them before they reached the app. */
  attempts: string[]
}

export function runClaude(spec: RunSpec): { done: Promise<RunEnd>; cancel: () => void } {
  const child = spawn(spec.binary, spec.args, { cwd: spec.cwd, env: spec.env ?? process.env, stdio: ['pipe', 'pipe', 'pipe'] })
  let cancelled = false
  let failure: Error | null = null
  let inits = 0
  const end: RunEnd = { code: null, text: '', isError: false, limits: [], attempts: [] }
  const allowed = new Set(spec.role.tools.map(mcpToolName))
  const fail = (err: Error) => {
    failure ??= err
    stop(child)
  }
  const initTimer = setTimeout(() => !inits && fail(new InitFailed('No start event from the CLI within 30 s.')), spec.initTimeoutMs ?? 30_000)
  const timer = setTimeout(() => fail(new Error(`Stopped after ${Math.round(spec.timeoutMs / 1000)} s.`)), spec.timeoutMs)
  let stderr = ''
  child.stderr!.on('data', (c: Buffer) => (stderr = (stderr + c.toString()).slice(-8000)))
  child.stdin!.on('error', () => {})
  child.stdin!.end(spec.prompt)
  let buf = ''
  const feed = (line: string) => {
    let ev: Record<string, any>
    try {
      ev = JSON.parse(line)
    } catch {
      return
    }
    // After any failure nothing more is acted on: a later good-looking start event must never release mail.
    if (failure) return
    if (ev.type === 'system' && ev.subtype === 'init') {
      if (++inits > 1) return fail(new InitFailed('A second start event arrived.'))
      const check = checkInit(ev, spec.role)
      if (!check.ok) return fail(new InitFailed(check.reason))
      spec.onArmed(check)
    } else if (ev.type === 'assistant') {
      for (const c of ev.message?.content ?? []) if (c?.type === 'tool_use' && !allowed.has(String(c.name))) end.attempts.push(String(c.name))
    } else if (ev.type === 'result') {
      if (!inits) return fail(new InitFailed('A result came before any start event.'))
      end.text = String(ev.result ?? '')
      end.isError = Boolean(ev.is_error)
      const u = ev.usage ?? {}
      end.usage = { inputTokens: u.input_tokens, outputTokens: u.output_tokens, costUsd: ev.total_cost_usd }
    } else if (typeof ev.type === 'string' && /rate_limit/.test(ev.type)) end.limits.push(JSON.stringify(ev).slice(0, 300))
  }
  child.stdout!.on('data', (c: Buffer) => {
    buf += c.toString()
    let nl: number
    while ((nl = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, nl).trim()
      buf = buf.slice(nl + 1)
      if (line) feed(line)
    }
  })
  const done = new Promise<RunEnd>((resolve, reject) => {
    child.on('error', (e) => (clearTimeout(initTimer), clearTimeout(timer), reject(e)))
    child.on('close', (code) => {
      clearTimeout(initTimer)
      clearTimeout(timer)
      if (buf.trim()) feed(buf.trim())
      end.code = code
      if (cancelled) return reject(new Error('Cancelled.'))
      if (failure) return reject(failure)
      if (inits !== 1) return reject(new InitFailed('The CLI ended without a start event, so the tool check never ran.'))
      if (code !== 0 && !end.text) return reject(new Error(stderr.trim().split('\n').slice(-2).join(' ') || `The CLI stopped (exit code ${code}).`))
      resolve(end)
    })
  })
  return {
    done,
    cancel: () => {
      cancelled = true
      stop(child)
    }
  }
}
