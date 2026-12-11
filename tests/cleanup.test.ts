import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { applyCleanup, scanCleanup, undoCleanup } from '../electron/main/cleanup'
import { serializeResult } from '../electron/main/vault/results'
import { DEFAULT_RETENTION, isStale, retentionOf, validDay } from '../shared/cleanup'

const cleanup: (() => void)[] = []
afterEach(() => cleanup.splice(0).forEach((f) => f()))

const TODAY = '2026-12-11'
function setup() {
  const base = mkdtempSync(join(tmpdir(), 'cleanup-'))
  cleanup.push(() => rmSync(base, { recursive: true, force: true }))
  const roots = { vault: join(base, 'vault'), data: join(base, 'data') }
  const put = (root: 'vault' | 'data', rel: string, text: string) => {
    mkdirSync(dirname(join(roots[root], rel)), { recursive: true })
    writeFileSync(join(roots[root], rel), text)
  }
  const result = (status: 'new' | 'done' | 'dismissed', created: string) => serializeResult({ source: 's', title: 't', status, created, files: [], tasks: [], summary: 'body' })
  return { roots, put, result }
}

describe('retention', () => {
  it('is stale only after the limit, and never below the minimum', () => {
    expect(isStale('2026-11-11', TODAY, 30)).toBe(false) // exactly 30 days
    expect(isStale('2026-11-10', TODAY, 30)).toBe(true)
    expect(retentionOf({ briefs: 1, results: NaN })).toEqual({ ...DEFAULT_RETENTION, briefs: 7 })
  })
})

describe('dates', () => {
  it('accepts only real calendar dates', () => {
    for (const ok of ['2026-02-28', '2028-02-29', '2026-12-31']) expect(validDay(ok)).toBe(ok)
    for (const bad of ['2026-02-31', '2026-02-29', '2026-13-01', '2026-00-10', '2026-04-31', '2026-1-01', '2026-10-01x', '', undefined]) expect(validDay(bad)).toBeNull()
    expect(isStale('2026-02-31', TODAY, 30)).toBe(false)
  })
})

describe('cleanup', () => {
  function fill() {
    const t = setup()
    t.put('vault', 'tasks/briefs/2026-10-01.md', 'old brief')
    t.put('vault', 'tasks/briefs/2026-12-10.md', 'new brief')
    t.put('vault', 'tasks/briefs/notes.md', 'user file with no date')
    t.put('vault', 'tasks/agent-output/mail/old-done.md', t.result('done', '2026-10-01T09:00:00'))
    t.put('vault', 'tasks/agent-output/mail/old-new.md', t.result('new', '2026-10-01T09:00:00'))
    t.put('vault', 'tasks/agent-output/mail/young.md', t.result('dismissed', '2026-12-01T09:00:00'))
    t.put('vault', 'tasks/agent-output/mail/not-a-result.md', '# my own note')
    t.put('vault', 'tasks/daily-todos.md', '- [x] old task')
    t.put('data', 'metrics/2026-08-01.jsonl', '{}')
    t.put('data', 'metrics/2026-11-01.jsonl', '{}')
    t.put('data', 'settings.json', '{}')
    t.put('data', 'sync-state.json', '{}')
    return t
  }

  it('lists only what is past its own limit, in the three app-owned places', () => {
    const { roots } = fill()
    expect(scanCleanup(roots, TODAY, DEFAULT_RETENTION).map((f) => f.path)).toEqual(['tasks/briefs/2026-10-01.md', 'metrics/2026-08-01.jsonl', 'tasks/agent-output/mail/old-done.md'])
    expect(scanCleanup(roots, TODAY, { ...DEFAULT_RETENTION, briefs: 90, data: 200 }).map((f) => f.area)).toEqual(['results'])
  })

  it('deletes exactly the previewed set and Undo brings back the same bytes', () => {
    const { roots } = fill()
    const preview = scanCleanup(roots, TODAY, DEFAULT_RETENTION)
    const before = preview.map((f) => readFileSync(join(roots[f.where], f.path)))
    const held = applyCleanup(roots, preview)
    expect(held.map((h) => h.path)).toEqual(preview.map((f) => f.path))
    for (const f of preview) expect(existsSync(join(roots[f.where], f.path))).toBe(false)
    for (const kept of ['tasks/briefs/2026-12-10.md', 'tasks/briefs/notes.md', 'tasks/agent-output/mail/old-new.md', 'tasks/agent-output/mail/young.md', 'tasks/agent-output/mail/not-a-result.md', 'tasks/daily-todos.md']) expect(existsSync(join(roots.vault, kept))).toBe(true)
    expect(existsSync(join(roots.data, 'settings.json')) && existsSync(join(roots.data, 'metrics/2026-11-01.jsonl'))).toBe(true)
    expect(scanCleanup(roots, TODAY, DEFAULT_RETENTION)).toEqual([])
    const back = undoCleanup(roots, held)
    expect(back).toHaveLength(preview.length)
    preview.forEach((f, i) => expect(readFileSync(join(roots[f.where], f.path)).equals(before[i])).toBe(true))
  })

  it('never lists a file or result with an impossible date', () => {
    const { roots, put, result } = setup()
    put('vault', 'tasks/briefs/2026-02-31.md', 'x')
    put('vault', 'tasks/briefs/2026-13-01.md', 'x')
    put('data', 'metrics/2026-04-31.jsonl', '{}')
    put('vault', 'tasks/agent-output/mail/bad.md', result('done', '2026-02-31T09:00:00'))
    put('vault', 'tasks/agent-output/mail/good.md', result('done', '2026-09-01T09:00:00'))
    expect(scanCleanup(roots, TODAY, DEFAULT_RETENTION).map((f) => f.path)).toEqual(['tasks/agent-output/mail/good.md'])
  })

  it('does not overwrite a file that exists again when undone', () => {
    const { roots, put } = fill()
    const held = applyCleanup(roots, scanCleanup(roots, TODAY, DEFAULT_RETENTION))
    put('vault', 'tasks/briefs/2026-10-01.md', 'written since')
    expect(undoCleanup(roots, held)).toHaveLength(held.length - 1)
    expect(readFileSync(join(roots.vault, 'tasks/briefs/2026-10-01.md'), 'utf8')).toBe('written since')
  })
})
