import type { HarnessSnapshot } from '../../../shared/harness'

/** Read-only by design: there is no way to start, message or change a run through it. */
export interface HarnessAdapter {
  /** The runs of one harness project, never of all projects. */
  listRuns(projectId: string): Promise<HarnessSnapshot>
}

export async function readRuns(adapter: HarnessAdapter | undefined, projectId: string): Promise<HarnessSnapshot> {
  if (!projectId.trim()) throw new Error('A harness project is required')
  if (!adapter) return { connection: 'absent' }
  try {
    return await adapter.listRuns(projectId)
  } catch {
    // The error text is dropped: it could carry paths or output of the outside tool.
    return { connection: 'limited', reason: 'unavailable' }
  }
}
