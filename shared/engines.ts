// Types of the engine layer (electron/main/ai) behind the app's own AI features, shared with the renderer.

export type EngineId = 'claude' | 'codex' | 'agy' | 'ollama' | 'command'

/** One login of one CLI. `configDir` is that CLI's home (CLAUDE_CONFIG_DIR / CODEX_HOME); unset = the CLI's default account. */
export interface AccountProfile {
  id: string
  engine: EngineId
  label: string
  configDir?: string
  /** Default model on this profile. Required for ollama. */
  model?: string
  /** ollama: server address (default http://127.0.0.1:11434). */
  baseUrl?: string
  /** ollama: how long the model stays loaded after a run: `0` unloads at once (default), or e.g. `5m`. */
  keepAlive?: string
  /** command: the program and its arguments; `{prompt}` is replaced by the prompt (else it is appended). Text in, text out. */
  command?: string[]
}

export interface Usage {
  inputTokens?: number
  outputTokens?: number
  /** Input served from the provider's prompt cache (cheap) and written to it (dearer), when the CLI reports them. */
  cacheReadTokens?: number
  cacheWriteTokens?: number
  costUsd?: number
}

/** One usage window of an account (the CLIs' 5-hour and weekly windows), as a percent used. Estimates read from the CLIs' own reports. */
export interface LimitWindow {
  usedPct: number
  /** ISO time the window resets. */
  resetsAt: string
}
export interface Limits {
  fiveHour?: LimitWindow
  weekly?: LimitWindow
  /** When we last saw this report. */
  asOf: string
}

/** Whether a CLI the app's own AI features can use is installed. */
export interface CliInfo {
  engine: EngineId
  path?: string
  version?: string
  error?: string
}
