import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { readRuns } from '../electron/main/harness/adapter'
import { upComputerAdapter, type UpComputerSource } from '../electron/main/harness/upcomputer'

const sample = readFileSync(join(__dirname, 'sample/harness/thread-list.json'), 'utf8')

const fake = (list = sample, version: string | null = 't3 v0.0.43'): UpComputerSource => ({
  version: async () => version,
  threadList: vi.fn(async () => list)
})

const read = (source: UpComputerSource) => readRuns(upComputerAdapter(source), 'project-a')

async function runs(list = sample) {
  const snapshot = await read(fake(list))
  if (snapshot.connection !== 'ok') throw new Error(snapshot.connection)
  return Object.fromEntries(snapshot.runs.map((r) => [r.threadId, r]))
}

describe('harness run status', () => {
  it('lists only the asked project and asks the source for it', async () => {
    const source = fake()
    const snapshot = await read(source)
    expect(source.threadList).toHaveBeenCalledWith('project-a', expect.any(AbortSignal))
    expect(snapshot.connection === 'ok' && snapshot.runs.every((r) => r.projectId === 'project-a')).toBe(true)
    expect((await runs())['t-other']).toBeUndefined()
    await expect(readRuns(upComputerAdapter(source), ' ')).rejects.toThrow('project is required')
  })

  it('maps the documented states and accepts extra fields', async () => {
    const all = await runs()
    expect(Object.fromEntries(Object.values(all).map((r) => [r.providerState, r.state]))).toEqual({
      preparing: 'queued', queued: 'queued', starting: 'queued', running: 'running', waiting: 'running', completed: 'done',
      failed: 'failed', interrupted: 'stopped', cancelled: 'stopped', rolled_back: 'stopped', idle: 'idle', paused_somehow: 'unknown'
    })
    expect(all['t-running']).toEqual({
      threadId: 't-running', projectId: 'project-a', title: 'Sample running run  ~2h', state: 'running', providerState: 'running',
      updatedAt: '2026-01-05T10:00:00.000Z', link: 'example://thread/t-running'
    })
  })

  it('says waiting for you only for a counted request', async () => {
    const item = { threadId: 't', projectId: 'project-a', title: 'x', status: 'running', updatedAt: '2026-01-05T10:00:00Z' }
    expect((await runs(JSON.stringify([{ ...item, pendingRequestCount: 1 }]))).t.state).toBe('waiting_for_you')
    expect((await runs(JSON.stringify([{ ...item, pendingRequestCount: 0, blockedOnThreadWait: true }]))).t.state).toBe('running')
    expect((await runs(JSON.stringify([{ ...item, status: 'toString' }]))).t.state).toBe('unknown')
  })

  it('accepts the version output with its trailing newline', async () => {
    expect((await read(fake(sample, 't3 v0.0.43\n'))).connection).toBe('ok')
  })

  it('is absent without an adapter or an installed harness', async () => {
    expect(await readRuns(undefined, 'project-a')).toEqual({ connection: 'absent' })
    const source = fake(sample, null)
    expect(await read(source)).toEqual({ connection: 'absent' })
    expect(source.threadList).not.toHaveBeenCalled()
  })

  it('limits the connection for an unsupported version without reading', async () => {
    for (const version of ['t3 v0.0.44', 't3 v0.0.43-nightly.1', 't3 v0.0.43.1', 't3 v0.0.43+build', 't3 v0.0.43 dirty', 'other v0.0.43', '0.0.43', 't3 v0.0.43\nupdate available', 'unexpected', '']) {
      const source = fake(sample, version)
      expect(await read(source)).toEqual({ connection: 'limited', reason: 'unsupported_version' })
      expect(source.threadList).not.toHaveBeenCalled()
    }
  })

  it('limits the connection for malformed data', async () => {
    const good = JSON.parse(sample)[0]
    const bad = ['', 'not json', '{"threads":[]}', '[null]', JSON.stringify([good, { ...good, status: 3 }]),
      JSON.stringify([{ ...good, projectId: undefined }]), JSON.stringify([{ ...good, updatedAt: 'soon' }]),
      ...[0.5, -1, '1', null, true, 2 ** 53].map((pendingRequestCount) => JSON.stringify([{ ...good, pendingRequestCount }]))]
    for (const list of bad) expect(await read(fake(list))).toEqual({ connection: 'limited', reason: 'malformed_data' })
  })

  it('reports a failing source without its error text', async () => {
    const source: UpComputerSource = { ...fake(), threadList: async () => Promise.reject(new Error('/some/path failed')) }
    expect(await read(source)).toEqual({ connection: 'limited', reason: 'unavailable' })
  })
})
