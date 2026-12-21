// What the app shows of an agent run: its status and every tool call it made, allowed or denied.

export type AgentStatus = 'starting' | 'running' | 'done' | 'failed' | 'cancelled' | 'skipped'

export interface AgentCall {
  tool: string
  allowed: boolean
  /** Why a call was refused. */
  reason?: string
  /** The mail id of a mail_get. */
  detail?: string
  at: string
}

export interface AgentRun {
  gmail?: boolean
  id: string
  role: string
  label: string
  status: AgentStatus
  startedAt: string
  endedAt?: string
  /** Why a run failed or was cancelled. */
  reason?: string
  /** The model's closing line. */
  summary?: string
  wrapUp?: { text: string; scope: string }
  note?: string
  calls: AgentCall[]
  /** Tool and plugin lists the CLI reported at start, as checked before mail was released. */
  tools?: string[]
  plugins?: string[]
  usage?: { inputTokens?: number; outputTokens?: number; costUsd?: number }
  limits?: string[]
}
