// Runs of an outside harness, as AI Center shows them. Provider-neutral and read-only: nothing here starts or changes a run.

export type HarnessState = 'idle' | 'queued' | 'running' | 'waiting_for_you' | 'done' | 'failed' | 'stopped' | 'unknown'

/** A read older than this may no longer be true. */
export const STALE_MS = 90_000

export interface HarnessRun {
  threadId: string
  projectId: string
  /** Verbatim. */
  title: string
  state: HarnessState
  /** The provider's own status word, kept so an unknown one isn't lost. */
  providerState: string
  updatedAt: string
  link?: string
}

/** Why a harness that is there can't be read reliably. */
export type HarnessLimit = 'unsupported_version' | 'malformed_data' | 'unavailable'

export type HarnessSnapshot =
  | { connection: 'absent' }
  | { connection: 'limited'; reason: HarnessLimit }
  | { connection: 'ok'; runs: HarnessRun[] }

/** App-local: which thread belongs to which task. Nothing writes these yet. */
export interface RunLink {
  projectId: string
  taskId: string
  threadId: string
}

export interface LinkedRun {
  taskId: string
  threadId: string
  run?: HarnessRun
  /** The list was read and the thread isn't in it, as of `asOf`. Without `run` or this, nothing is known yet. */
  missing: boolean
}

export interface RunsView {
  projectId: string
  connection: 'loading' | HarnessSnapshot['connection']
  reason?: HarnessLimit
  /** When `runs` were last read; kept through later failures. */
  asOf?: string
  /** `runs` may no longer be true. */
  stale: boolean
  runs: HarnessRun[]
  links: LinkedRun[]
}
