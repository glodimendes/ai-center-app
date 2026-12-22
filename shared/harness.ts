// Runs of an outside harness, as AI Center shows them. Provider-neutral and read-only: nothing here starts or changes a run.

export type HarnessState = 'idle' | 'queued' | 'running' | 'waiting_for_you' | 'done' | 'failed' | 'stopped' | 'unknown'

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
