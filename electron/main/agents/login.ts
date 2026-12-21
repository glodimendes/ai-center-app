// The agents' own Claude login: an app-owned CLAUDE_CONFIG_DIR, never the user's own ~/.claude. The app never reads the token:
// it only asks whether a login exists there, and opens Terminal so the user signs in.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { chmodSync, existsSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'

export function agentClaudeDir(dataDir: string): string {
  return join(dataDir, 'agents', 'claude-config')
}

export function ensureAgentClaudeDir(dir: string) {
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  chmodSync(dir, 0o700)
}

/** macOS keychain item the CLI uses for a config folder: the service name carries the first 8 hex of the folder path's SHA-256. */
export function keychainService(dir: string): string {
  return `Claude Code-credentials-${createHash('sha256').update(dir).digest('hex').slice(0, 8)}`
}

/**
 * Is there a login stored for exactly this folder? `claude auth status` is not used: in a folder with no login it
 * falls back to the user's own default login and still says "loggedIn" (seen 2026-12-17), which would break "no fallback".
 * The item's existence is checked without reading its secret.
 */
export function isSignedIn(dir: string, platform: NodeJS.Platform = process.platform, find: (service: string) => boolean = keychainHas): boolean {
  if (platform === 'darwin' && find(keychainService(dir))) return true
  return existsSync(join(dir, '.credentials.json'))
}

function keychainHas(service: string): boolean {
  try {
    execFileSync('/usr/bin/security', ['find-generic-password', '-s', service], { stdio: 'ignore' })
    return true
  } catch {
    return false
  }
}

const q = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`

/** The shell line Terminal runs: the sign-in of the unmodified CLI, in the app-owned folder. */
export function signInCommand(dir: string, binary: string): string {
  return `CLAUDE_CONFIG_DIR=${q(dir)} ${q(binary)} auth login`
}

/** osascript arguments that open Terminal with that line. */
export function terminalArgs(command: string): string[] {
  const esc = command.replace(/\\/g, '\\\\').replace(/"/g, '\\"')
  return ['-e', 'tell application "Terminal"', '-e', 'activate', '-e', `do script "${esc}"`, '-e', 'end tell']
}

/** Variables that would give the run a login other than the app-owned folder's. */
export const AUTH_ENV = ['CLAUDE_CODE_OAUTH_TOKEN', 'ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'CLAUDE_CODE_USE_BEDROCK', 'CLAUDE_CODE_USE_VERTEX']

export function agentEnv(dir: string, base: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...base, CLAUDE_CONFIG_DIR: dir }
  for (const k of AUTH_ENV) delete env[k]
  return env
}
