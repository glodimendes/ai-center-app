import type { HarnessSnapshot } from '../../../shared/harness'

export const TIMEOUT_MS = 10_000

/** Read-only by design: there is no way to start, message or change a run through it. */
export interface HarnessAdapter {
  /** The runs of one harness project, never of all projects. */
  /** On abort the answer is no longer wanted: an adapter must stop its work (kill the process it started). */
  listRuns(projectId: string, signal?: AbortSignal): Promise<HarnessSnapshot>
}

/** Always settles: a read without an answer after `timeoutMs` is aborted and reads as unavailable. */
export async function readRuns(adapter: HarnessAdapter | undefined, projectId: string, timeoutMs = TIMEOUT_MS): Promise<HarnessSnapshot> {
  if (!projectId.trim()) throw new Error('A harness project is required')
  if (!adapter) return { connection: 'absent' }
  const abort = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined
  const gaveUp = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      abort.abort()
      reject(new Error('timeout'))
    }, timeoutMs)
  })
  try {
    return await Promise.race([adapter.listRuns(projectId, abort.signal), gaveUp])
  } catch {
    // The error text is dropped: it could carry paths or output of the outside tool.
    return { connection: 'limited', reason: 'unavailable' }
  } finally {
    clearTimeout(timer)
  }
}
