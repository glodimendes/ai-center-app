import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TIMEOUT_MS, type HarnessAdapter } from '../electron/main/harness/adapter'
import { MIN_POLL_MS, POLL_MS, RunSnapshots, STALE_MS } from '../electron/main/harness/snapshot'
import type { HarnessRun, HarnessSnapshot, RunLink } from '../shared/harness'

const links: RunLink[] = JSON.parse(readFileSync(join(__dirname, 'sample/harness/links.json'), 'utf8'))

const run = (threadId: string, projectId = 'project-a'): HarnessRun =>
  ({ threadId, projectId, title: threadId, state: 'running', providerState: 'running', updatedAt: '2026-01-05T10:00:00Z' })

const ok = (...runs: HarnessRun[]): HarnessSnapshot => ({ connection: 'ok', runs })
const down: HarnessSnapshot = { connection: 'limited', reason: 'unavailable' }

/** Every call stays open until the test answers it. */
function fake() {
  const calls: { projectId: string; signal?: AbortSignal; answer: (s: HarnessSnapshot) => void }[] = []
  const adapter: HarnessAdapter = { listRuns: (projectId, signal) => new Promise((answer) => void calls.push({ projectId, signal, answer })) }
  const answer = async (s: HarnessSnapshot) => {
    calls.at(-1)!.answer(s)
    await vi.advanceTimersByTimeAsync(0)
  }
  return { adapter, calls, answer }
}

const after = (ms: number) => vi.advanceTimersByTimeAsync(ms)

beforeEach(() => void vi.useFakeTimers({ now: new Date('2026-01-05T10:00:00Z') }))
afterEach(() => void vi.useRealTimers())

describe('linked run snapshot', () => {
  it('polls one call at a time and waits between calls', async () => {
    const f = fake()
    const s = new RunSnapshots(f.adapter, { pollMs: 1 })
    expect(s.view(links)).toBeNull()
    s.setProject('project-a')
    s.setProject('project-a')
    expect(s.refresh()).toBe(s.refresh())
    expect(f.calls).toHaveLength(1)
    await f.answer(ok())
    await after(MIN_POLL_MS - 1)
    expect(f.calls).toHaveLength(1)
    await after(1)
    expect(f.calls).toHaveLength(2)
    await f.answer(ok())
    s.setProject(null)
    await after(POLL_MS * 3)
    expect(f.calls).toHaveLength(2)
  })

  it('links only this project by thread id, and marks a missing thread', async () => {
    const f = fake()
    const s = new RunSnapshots(f.adapter)
    s.setProject('project-a')
    expect(s.view(links)).toMatchObject({ connection: 'loading', stale: false })
    expect(s.view(links)!.links.every((l) => !l.run && !l.missing)).toBe(true)
    await f.answer(ok(run('t-running'), run('t-completed'), run('t-other', 'project-b')))
    const view = s.view(links)!
    expect(view.runs.map((r) => r.threadId)).toEqual(['t-running', 't-completed'])
    expect(view.links.map((l) => [l.taskId, l.threadId, l.run?.threadId, l.missing])).toEqual([
      ['task-1', 't-running', 't-running', false],
      ['task-1', 't-completed', 't-completed', false],
      ['task-2', 't-gone', undefined, true],
      ['task-3', 't-other', undefined, true]
    ])
  })

  it('keeps the last good data and its time through a failure, then recovers', async () => {
    const f = fake()
    const s = new RunSnapshots(f.adapter)
    s.setProject('project-a')
    await f.answer(ok(run('t-running')))
    await after(POLL_MS)
    await f.answer(down)
    expect(s.view()).toMatchObject({ connection: 'limited', reason: 'unavailable', stale: true, asOf: '2026-01-05T10:00:00.000Z' })
    expect(s.view()!.runs).toHaveLength(1)
    await after(POLL_MS)
    await f.answer(ok())
    expect(s.view()).toMatchObject({ connection: 'ok', stale: false, runs: [], asOf: '2026-01-05T10:01:00.000Z' })
    expect(s.view()!.reason).toBeUndefined()
  })

  it('calls old data stale', async () => {
    const f = fake()
    const s = new RunSnapshots(f.adapter, { pollMs: STALE_MS * 2 })
    s.setProject('project-a')
    await f.answer(ok(run('t-running')))
    await after(STALE_MS)
    expect(s.view()!.stale).toBe(false)
    await after(1)
    expect(s.view()!.stale).toBe(true)
  })

  it('aborts a call that never answers and polls again', async () => {
    const f = fake()
    const s = new RunSnapshots(f.adapter)
    s.setProject('project-a')
    await f.answer(ok(run('t-running')))
    await after(POLL_MS + TIMEOUT_MS - 1)
    expect(f.calls[1].signal!.aborted).toBe(false)
    await after(1)
    expect(f.calls[1].signal!.aborted).toBe(true)
    expect(s.view()).toMatchObject({ connection: 'limited', reason: 'unavailable', stale: true })
    await after(POLL_MS)
    expect(f.calls).toHaveLength(3)
    await f.answer(ok(run('t-completed')))
    f.calls[1].answer(ok(run('t-late')))
    await after(0)
    expect(s.view()).toMatchObject({ connection: 'ok', stale: false })
    expect(s.view()!.runs.map((r) => r.threadId)).toEqual(['t-completed'])
  })

  it('does not blame a new project for the old one timing out', async () => {
    const f = fake()
    const s = new RunSnapshots(f.adapter)
    s.setProject('project-a')
    await after(TIMEOUT_MS - 1)
    s.setProject('project-b')
    expect(f.calls).toHaveLength(1)
    await after(1)
    expect(f.calls.map((c) => c.projectId)).toEqual(['project-a', 'project-b'])
    expect(s.view()).toMatchObject({ projectId: 'project-b', connection: 'loading' })
    await f.answer(ok(run('t-other', 'project-b')))
    expect(s.view()).toMatchObject({ connection: 'ok', stale: false })
  })

  it('keeps its cache apart from what the adapter and readers hold', async () => {
    const f = fake()
    const s = new RunSnapshots(f.adapter)
    s.setProject('project-a')
    const source = run('t-running')
    await f.answer(ok(source))
    source.title = 'changed'
    const view = s.view(links)!
    view.runs[0].threadId = 'changed'
    view.links[0].run!.title = 'changed'
    expect(s.view(links)!.links[0].run).toMatchObject({ threadId: 't-running', title: 't-running' })
  })

  it('drops the answer for a project that is no longer asked for', async () => {
    const f = fake()
    const s = new RunSnapshots(f.adapter)
    s.setProject('project-a')
    s.setProject('project-b')
    expect(f.calls).toHaveLength(1)
    await f.answer(ok(run('t-running')))
    expect(s.view(links)).toMatchObject({ projectId: 'project-b', connection: 'loading', runs: [] })
    expect(f.calls.map((c) => c.projectId)).toEqual(['project-a', 'project-b'])
    // Away and back: the answer to the first question is still not this one's.
    s.setProject('project-a')
    await f.answer(ok(run('t-other', 'project-b')))
    expect(s.view()).toMatchObject({ projectId: 'project-a', connection: 'loading', runs: [] })
    s.setProject(null)
    await f.answer(ok(run('t-running')))
    expect(s.view()).toBeNull()
    await after(POLL_MS)
    expect(f.calls).toHaveLength(3)
  })

  it('shows nothing from before once the harness is absent', async () => {
    const f = fake()
    const s = new RunSnapshots(f.adapter)
    s.setProject('project-a')
    await f.answer(ok(run('t-running')))
    await after(POLL_MS)
    await f.answer({ connection: 'absent' })
    expect(s.view(links)).toMatchObject({ connection: 'absent', runs: [], stale: false })
    expect(s.view(links)!.asOf).toBeUndefined()
    const none = new RunSnapshots(undefined)
    none.setProject('project-a')
    await after(0)
    expect(none.view()).toMatchObject({ connection: 'absent', runs: [] })
  })
})
