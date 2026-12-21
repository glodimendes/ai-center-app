import { mkdtempSync, readFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { CONTEXT_MODELS } from './models'
import type { Engine, EngineEvent } from './types'

/** Codex reports `primary` (300 min = 5 h) and `secondary` (10080 min = weekly) with used_percent and resets_at (epoch seconds). */
export function codexLimits(rl: any): { fiveHour?: { usedPct: number; resetsAt: string }; weekly?: { usedPct: number; resetsAt: string } } {
  const out: ReturnType<typeof codexLimits> = {}
  for (const w of [rl?.primary, rl?.secondary]) {
    if (!w || typeof w.used_percent !== 'number' || !w.resets_at) continue
    const win = { usedPct: w.used_percent, resetsAt: new Date(w.resets_at * 1000).toISOString() }
    if (w.window_minutes === 300) out.fiveHour = win
    else if (w.window_minutes === 10080) out.weekly = win
  }
  return out
}

/** Names of the MCP servers a Codex config.toml defines (`[mcp_servers.NAME]`, also quoted and `[mcp_servers.NAME.env]` sub-tables). Read-only text parse. */
export function codexMcpServerNames(toml: string): string[] {
  const names = new Set<string>()
  for (const m of toml.matchAll(/^\s*\[\s*mcp_servers\s*\.\s*(?:"((?:[^"\\]|\\.)+)"|'([^']+)'|([A-Za-z0-9_-]+))/gm)) names.add(m[1] ?? m[2] ?? m[3])
  return [...names]
}

export function codexConfiguredMcpServers(configDir?: string): string[] {
  try { return codexMcpServerNames(readFileSync(join(configDir ?? process.env.CODEX_HOME ?? join(homedir(), '.codex'), 'config.toml'), 'utf8')) } catch { return [] }
}

/** `-c` overrides that switch off the user's own MCP servers (verified: `mcp_servers={}` does nothing, per-server `enabled=false` does; a name with dots or spaces can't be addressed by `-c`, so it is skipped). */
export function codexMcpOff(names: string[]): string[] {
  return names.filter((n) => /^[A-Za-z0-9_-]+$/.test(n)).flatMap((n) => ['-c', `mcp_servers.${n}.enabled=false`])
}

/** Account connectors, plugins and the built-in computer/browser tools bring MCP servers that are not in config.toml. Switched off best effort: `codex features list` shows the flags off, but whether every plugin-provided server then stays out of a run was not checked (no `exec`, it needs the user's login), hence the Settings warning. */
export const CODEX_FEATURES_OFF = ['apps', 'plugins', 'computer_use', 'browser_use'].flatMap((f) => ['-c', `features.${f}=false`])

/**
 * Codex CLI. It has no switch to turn its shell off, so the sandbox is the limit: `workspace-write` for edits
 * (writes stay inside the folder, no network) and `read-only` from an empty folder for answers.
 */
export const codexCli: Engine = {
  id: 'codex',
  chat: true,
  readsFiles: true,
  prepare(spec) {
    if (spec.mode === 'tools') throw new Error('Codex has no per-tool restrictions, so it can\'t run read-only tool agents like the daily brief.')
    const model = spec.model ?? spec.profile.model ?? CONTEXT_MODELS.codex.model
    const effort = spec.effort ?? CONTEXT_MODELS.codex.effort
    const dir = mkdtempSync(join(tmpdir(), 'planner-codex-'))
    const last = join(dir, 'last.txt')
    const edit = spec.mode === 'edit'
    // `read` looks at the vault but can't write (read-only sandbox); `ask` sees nothing.
    const cwd = edit || spec.mode === 'read' ? spec.cwd : dir
    const sandbox = edit ? 'workspace-write' : 'read-only'
    const common = ['-m', model, '-c', `model_reasoning_effort="${effort}"`, ...CODEX_FEATURES_OFF, ...codexMcpOff(codexConfiguredMcpServers(spec.profile.configDir)), '--skip-git-repo-check']
    // A chat keeps its thread so the next turn can resume it. `exec resume` has no -s/-C: the sandbox goes in as config, the folder is the process cwd.
    const args = spec.session?.resume
      ? ['exec', 'resume', ...common, '-c', `sandbox_mode="${sandbox}"`, ...(edit && spec.addDirs?.length ? ['-c', `sandbox_workspace_write.writable_roots=${JSON.stringify(spec.addDirs)}`] : []), '--json', '-o', last, spec.session.id, spec.prompt]
      : ['exec', ...common, '-C', cwd, '-s', sandbox, ...(edit ? (spec.addDirs ?? []).flatMap((d) => ['--add-dir', d]) : []), ...(spec.session ? [] : ['--ephemeral']), ...(edit || spec.session ? ['--json'] : []), '-o', last, spec.prompt]
    return { binary: 'codex', args, cwd, output: edit || spec.session ? 'stream' : 'none', lastMessageFile: last, tempDir: dir }
  },
  parse(ev): EngineEvent[] {
    const out: EngineEvent[] = []
    if (ev.type === 'thread.started' && ev.thread_id) out.push({ type: 'session', id: String(ev.thread_id) })
    // With --json Codex reports failures (bad model, usage limit, login) on stdout, not stderr.
    if (ev.type === 'turn.failed' && ev.error?.message) out.push({ type: 'done', text: String(ev.error.message), isError: true })
    const item = ev.item ?? ev.msg
    if (item?.type === 'file_change') for (const ch of item.changes ?? []) out.push({ type: 'file_change', path: String(ch.path) })
    if (item?.type === 'agent_message' && item.text) out.push({ type: 'text', text: String(item.text) })
    if (item?.type === 'token_count' && item.rate_limits) out.push({ type: 'limits', limits: codexLimits(item.rate_limits) })
    if (item?.type === 'token_count' && item.info?.total_token_usage) {
      const u = item.info.total_token_usage
      out.push({ type: 'usage', usage: { inputTokens: u.input_tokens, outputTokens: u.output_tokens, cacheReadTokens: u.cached_input_tokens } })
    }
    return out
  }
}
