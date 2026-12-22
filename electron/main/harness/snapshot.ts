import { STALE_MS, type HarnessSnapshot, type RunLink, type RunsView } from '../../../shared/harness'
import { readRuns, TIMEOUT_MS, type HarnessAdapter } from './adapter'

export const POLL_MS = 30_000
export const MIN_POLL_MS = 5_000
export { STALE_MS }

export interface SnapshotOptions {
  pollMs?: number
  timeoutMs?: number
  staleMs?: number
}

type Context = Pick<RunsView, 'projectId' | 'connection' | 'reason' | 'asOf' | 'runs'>

/** The runs of one harness project, polled and kept in memory. A new context object per project change, so late answers are recognised. */
export class RunSnapshots {
  private context: Context | null = null
  private busy: Promise<void> | null = null
  private timer?: ReturnType<typeof setTimeout>

  constructor(private adapter: HarnessAdapter | undefined, private options: SnapshotOptions = {}) {}

  /** Polls this project from now on; null stops and forgets. */
  setProject(projectId: string | null): void {
    const id = projectId?.trim() || null
    if (id === (this.context?.projectId ?? null)) return
    clearTimeout(this.timer)
    this.context = id ? { projectId: id, connection: 'loading', runs: [] } : null
    void this.refresh()
  }

  /** One call to the harness at a time: asking during one gets the same promise. */
  refresh(): Promise<void> {
    const context = this.context
    if (!context) return Promise.resolve()
    if (this.busy) return this.busy
    clearTimeout(this.timer)
    this.busy = readRuns(this.adapter, context.projectId, this.options.timeoutMs ?? TIMEOUT_MS).then((snapshot) => {
      this.busy = null
      if (this.context === context) this.apply(context, snapshot)
      // The project changed while this call was out: its own read is due now.
      if (this.context && this.context !== context) void this.refresh()
      else if (this.context) this.timer = setTimeout(() => void this.refresh(), Math.max(MIN_POLL_MS, this.options.pollMs ?? POLL_MS))
    })
    return this.busy
  }

  private apply(context: Context, snapshot: HarnessSnapshot): void {
    context.connection = snapshot.connection
    context.reason = snapshot.connection === 'limited' ? snapshot.reason : undefined
    if (snapshot.connection === 'ok') {
      context.runs = snapshot.runs.filter((r) => r.projectId === context.projectId).map((r) => ({ ...r }))
      context.asOf = new Date().toISOString()
    } else if (snapshot.connection === 'absent') {
      // No harness is not a failed read: there is nothing to keep showing.
      context.runs = []
      context.asOf = undefined
    }
  }

  view(links: RunLink[] = []): RunsView | null {
    const c = this.context
    if (!c) return null
    const stale = !!c.asOf && (c.connection !== 'ok' || Date.now() - Date.parse(c.asOf) > (this.options.staleMs ?? STALE_MS))
    // Copies: what a reader does to a view must not reach the cache.
    const runs = c.runs.map((r) => ({ ...r }))
    return {
      ...c,
      runs,
      stale,
      links: links
        .filter((l) => l.projectId === c.projectId)
        .map(({ taskId, threadId }) => {
          const run = runs.find((r) => r.threadId === threadId)
          return { taskId, threadId, run, missing: !run && !!c.asOf }
        })
    }
  }
}
