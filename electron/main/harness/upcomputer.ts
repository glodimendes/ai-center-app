import type { HarnessRun, HarnessSnapshot, HarnessState } from '../../../shared/harness'
import type { HarnessAdapter } from './adapter'

/** Where the adapter gets its text from. Only fakes exist so far. */
export interface UpComputerSource {
  /** What `up --version` prints, or null when Up.computer isn't installed. */
  version(signal?: AbortSignal): Promise<string | null>
  /** What `up thread list --project <id> --json` prints. */
  threadList(projectId: string, signal?: AbortSignal): Promise<string>
}

/** Versions whose thread list was checked. Anything else reads as a limited connection. */
export const SUPPORTED_VERSIONS = ['0.0.43']

// `waiting` is a run holding for its own background work, not for the user.
const STATES: Record<string, HarnessState> = {
  idle: 'idle',
  preparing: 'queued',
  queued: 'queued',
  starting: 'queued',
  running: 'running',
  waiting: 'running',
  completed: 'done',
  failed: 'failed',
  interrupted: 'stopped',
  cancelled: 'stopped',
  rolled_back: 'stopped'
}

const text = (v: unknown): v is string => typeof v === 'string' && v !== ''
const count = (v: unknown): v is number => Number.isSafeInteger(v) && (v as number) >= 0

// The whole output must be the version: a longer one must not pass as a supported prefix.
const VERSION = /^t3 v(\d+\.\d+\.\d+(?:-[\w.]+)?)$/

function toRun(item: unknown): HarnessRun | null {
  if (!item || typeof item !== 'object') return null
  const t = item as Record<string, unknown>
  const { threadId, projectId, title, status, updatedAt, link, pendingRequestCount } = t
  if (!text(threadId) || !text(projectId) || typeof title !== 'string' || !text(status)) return null
  if (!text(updatedAt) || Number.isNaN(Date.parse(updatedAt))) return null
  if (pendingRequestCount !== undefined && !count(pendingRequestCount)) return null
  // Only a counted request means "waiting for you". Flags such as blockedOnThreadWait don't.
  const asks = count(pendingRequestCount) && pendingRequestCount > 0
  return {
    threadId,
    projectId,
    title,
    state: asks ? 'waiting_for_you' : Object.hasOwn(STATES, status) ? STATES[status] : 'unknown',
    providerState: status,
    updatedAt,
    ...(text(link) ? { link } : {})
  }
}

/** One bad entry limits the whole list: a partial one would look complete. */
export function parseThreadList(json: string, projectId: string): HarnessSnapshot {
  const malformed: HarnessSnapshot = { connection: 'limited', reason: 'malformed_data' }
  let data: unknown
  try {
    data = JSON.parse(json)
  } catch {
    return malformed
  }
  if (!Array.isArray(data)) return malformed
  const runs: HarnessRun[] = []
  for (const item of data) {
    const run = toRun(item)
    if (!run) return malformed
    if (run.projectId === projectId) runs.push(run)
  }
  return { connection: 'ok', runs }
}

export function upComputerAdapter(source: UpComputerSource): HarnessAdapter {
  return {
    async listRuns(projectId, signal) {
      const printed = await source.version(signal)
      // A version answered after the read was given up must not start the list call.
      signal?.throwIfAborted()
      if (printed === null) return { connection: 'absent' }
      const version = VERSION.exec(printed.trim())?.[1]
      if (!version || !SUPPORTED_VERSIONS.includes(version)) return { connection: 'limited', reason: 'unsupported_version' }
      return parseThreadList(await source.threadList(projectId, signal), projectId)
    }
  }
}
