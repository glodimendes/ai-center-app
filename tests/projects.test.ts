import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { hubMeta, isDay, type ProjectDashboard, type ProjectHistory } from '@shared/dashboard'
import { ARCHIVE_DIR, TODOS_FILE, hubFile, weeklyFile } from '@shared/paths'
import type { Task } from '@shared/types'
import { setHubDeadline } from '../electron/main/vault/edits'
import { parseTasks } from '../electron/main/vault/parser'
import { DEFAULT_PREFERENCES } from '../electron/main/vault/preferences'
import { VaultService } from '../electron/main/vault/service'
import { burnUp, compareWith, groupProjects, plannedLogged, runway, togglePin, workedDays } from '../src/lib/projects'

const project = (over: Partial<ProjectDashboard> = {}): ProjectDashboard => ({ id: 'Garden', label: 'Garden', headings: ['garden'], widgets: [], status: 'active', files: [], results: [], archived: [], timeIds: [], ...over })
const tasksOf = (text: string): Task[] => parseTasks(`## Garden\n${text}`, TODOS_FILE, DEFAULT_PREFERENCES.categories, new Date('2026-12-22T12:00:00')).tasks
const NOW = new Date('2026-12-22T12:00:00')

describe('project order', () => {
  const all = [['b', 'active'], ['a', 'active'], ['p', 'paused'], ['z', 'active'], ['d', 'done'], ['r', 'archived']].map(([id, status]) => ({ id, label: id, status: status as ProjectDashboard['status'] }))
  const ids = (list: { id: string }[]) => list.map((p) => p.id)

  it('puts pinned first, then active and paused A–Z; done and archived apart', () => {
    expect(ids(groupProjects(all).listed)).toEqual(['a', 'b', 'z', 'p'])
    const pinned = groupProjects(all, ['z', 'p', 'd', 'removed'])
    expect(ids(pinned.listed)).toEqual(['p', 'z', 'a', 'b'])
    expect(ids(pinned.archived)).toEqual(['d', 'r'])
  })

  it('pins and unpins', () => {
    expect(togglePin(undefined, 'a')).toEqual(['a'])
    expect(togglePin(['a', 'b'], 'a')).toEqual(['b'])
  })
})

describe('hub lines', () => {
  it('reads status and deadline, outside frontmatter and code', () => {
    expect(hubMeta('# A\n')).toEqual({ status: 'active' })
    expect(hubMeta('\uFEFF---\nStatus: done\n---\n# A\n```\nDeadline: 2027-01-01\n```\nStatus: Paused\r\nDeadline: 2027-02-03\r\n')).toEqual({ status: 'paused', deadline: '2027-02-03' })
    expect(hubMeta('Status: whenever\nDeadline: 2027-02-30\n')).toEqual({ status: 'active' })
    expect([isDay('2028-02-29'), isDay('2027-02-29'), isDay('soon')]).toEqual([true, false, false])
  })

  it('replaces, inserts after the status line or the title, and removes only that line', () => {
    const hub = '# A\n\nStatus: active\nDeadline: 2027-01-01\nText\n'
    expect(setHubDeadline(hub, '2027-03-04')).toBe('# A\n\nStatus: active\nDeadline: 2027-03-04\nText\n')
    expect(setHubDeadline(hub, null)).toBe('# A\n\nStatus: active\nText\n')
    expect(setHubDeadline('# A\n\nStatus: active\nText\n', '2027-03-04')).toBe('# A\n\nStatus: active\nDeadline: 2027-03-04\nText\n')
    expect(setHubDeadline('# A\n\nText\n', '2027-03-04')).toBe('# A\nDeadline: 2027-03-04\n\nText\n')
    expect(setHubDeadline('# A', '2027-03-04')).toBe('# A\nDeadline: 2027-03-04')
    expect(setHubDeadline('Text\n', '2027-03-04')).toBe('Deadline: 2027-03-04\nText\n')
    expect(setHubDeadline('---\na: 1\n---\nText\n', '2027-03-04')).toBe('---\na: 1\n---\nDeadline: 2027-03-04\nText\n')
    expect(setHubDeadline('---\na: 1\n---', '2027-03-04')).toBe('---\na: 1\n---\nDeadline: 2027-03-04')
    expect(setHubDeadline('\uFEFFText\n', '2027-03-04')).toBe('\uFEFFDeadline: 2027-03-04\nText\n')
    expect(setHubDeadline('Text\n', null)).toBe('Text\n')
  })

  it('leaves a sample inside a code block alone', () => {
    const block = '````md\n```\nDeadline: 2027-01-01\n```\n~~~~\n```` not a closer\n````\n'
    const hub = `# A\n${block}Status: active\n`
    expect(setHubDeadline(hub, '2027-03-04')).toBe(`${hub}Deadline: 2027-03-04\n`)
    expect(setHubDeadline(hub, null)).toBe(hub)
  })

  it('leaves lines inside comments alone', () => {
    for (const [open, close] of [['<!--', '-->'], ['%%', '%%']]) {
      const hub = `# A\n${open}\nDeadline: 2027-01-01\n${close}\nStatus: active\nDeadline: 2027-02-02\n`
      expect(hubMeta(hub)).toEqual({ status: 'active', deadline: '2027-02-02' })
      expect(setHubDeadline(hub, '2027-03-04')).toBe(hub.replace('2027-02-02', '2027-03-04'))
      expect(setHubDeadline(hub, null)).toBe(hub.replace('Deadline: 2027-02-02\n', ''))
    }
    // A comment the status line leaves open: the new line goes after it.
    expect(setHubDeadline('# A\nStatus: active <!-- why\nmore -->\nText\n', '2027-03-04')).toBe('# A\nStatus: active <!-- why\nmore -->\nDeadline: 2027-03-04\nText\n')
    // A mark that opens nothing is plain text.
    expect(hubMeta('# A `<!--`\nUse <!-- or 5%%\nDeadline: 2027-02-02\n').deadline).toBe('2027-02-02')
  })

  it('refuses an edit that could change how a comment is read', () => {
    for (const [open, close] of [['<!--', '-->'], ['%%', '%%']]) {
      // The due date line opens the comment.
      const hub = `# A\nDeadline: 2027-02-02 ${open} rationale\nStatus: archived\n${close}\n`
      expect(setHubDeadline(hub, '2027-03-04')).toBeNull()
      expect(setHubDeadline(hub, null)).toBeNull()
    }
    // A new line would follow one that may leave a comment open, precede one that closes it, or land in one.
    expect(setHubDeadline('# A\nStatus: active %% why\nmore %%\n', '2027-03-04')).toBeNull()
    expect(setHubDeadline('# A\nText %% why\nStatus: active\nmore %%\n', '2027-03-04')).toBeNull()
    expect(setHubDeadline('# A\nStatus: active\n<!-- never closed\n', '2027-03-04')).toBe('# A\nStatus: active\nDeadline: 2027-03-04\n<!-- never closed\n')
    expect(setHubDeadline('# A\nStatus: active <!--\nnever closed\n', '2027-03-04')).toBeNull()
    // Comments that open and close on the line are fine.
    expect(setHubDeadline('# A\nStatus: active <!-- why -->\n', '2027-03-04')).toBe('# A\nStatus: active <!-- why -->\nDeadline: 2027-03-04\n')
  })

  it('skips CRLF frontmatter when reading and editing', () => {
    const hub = '---\r\nStatus: done\r\nDeadline: 2027-01-01\r\n---\r\n# A\r\nStatus: active\r\nDeadline: 2027-02-02\r\n'
    expect(hubMeta(hub)).toEqual({ status: 'active', deadline: '2027-02-02' })
    expect(setHubDeadline(hub, '2027-03-04')).toBe(hub.replace('2027-02-02', '2027-03-04'))
  })

  it('keeps CRLF endings, and every other byte of a mixed file', () => {
    expect(setHubDeadline('# A\r\nStatus: active\r\nText\r\n', '2027-03-04')).toBe('# A\r\nStatus: active\r\nDeadline: 2027-03-04\r\nText\r\n')
    expect(setHubDeadline('# A\r\nDeadline: 2027-01-01\r\nx\ny\r\n', '2027-03-04')).toBe('# A\r\nDeadline: 2027-03-04\r\nx\ny\r\n')
    expect(setHubDeadline('# A\r\nDeadline: 2027-01-01\r\n', null)).toBe('# A\r\n')
  })
})

describe('setting a project due date', () => {
  let dir: string
  let vault: string
  const put = (path: string, text: string | Buffer) => {
    mkdirSync(dirname(join(vault, path)), { recursive: true })
    writeFileSync(join(vault, path), text)
  }
  const hub = () => readFileSync(join(vault, hubFile('Garden')), 'utf8')
  const service = () => new VaultService(vault, () => false, () => {})

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'projects-'))
    vault = join(dir, 'vault')
    put(hubFile('Garden'), '# Garden\nStatus: active\n')
  })
  afterEach(() => rmSync(dir, { recursive: true, force: true }))

  it('reads the file again before writing, so a later edit stays', () => {
    const s = service()
    expect(s.dashboards().projects[0]).toMatchObject({ status: 'active', files: [{ path: hubFile('Garden') }] })
    put(hubFile('Garden'), '# Garden\nStatus: paused\n\nAdded in another editor.\n')
    s.setProjectDeadline('Garden', '2027-03-04')
    expect(hub()).toBe('# Garden\nStatus: paused\nDeadline: 2027-03-04\n\nAdded in another editor.\n')
    s.setProjectDeadline('Garden', null)
    expect(hub()).toBe('# Garden\nStatus: paused\n\nAdded in another editor.\n')
  })

  it('leaves a note byte-identical when the due date line opens a comment', () => {
    const text = '# A\nDeadline: 2027-02-02 <!-- rationale\nStatus: archived\n-->\n'
    put(hubFile('Garden'), text)
    const before = hubMeta(hub())
    expect(service().setProjectDeadline('Garden', '2027-03-04')).toBe(false)
    expect(service().setProjectDeadline('Garden', null)).toBe(false)
    expect(hub()).toBe(text)
    expect(hubMeta(hub())).toEqual(before)
    expect(before).toEqual({ status: 'active', deadline: '2027-02-02' })
  })

  it('refuses a bad date, a missing project, a link and a file that is not UTF-8', () => {
    expect(() => service().setProjectDeadline('Garden', '2027-13-01')).toThrow('not a date')
    expect(() => service().setProjectDeadline('Nothing', '2027-01-01')).toThrow("wasn't changed")
    expect(() => service().setProjectDeadline('../Garden', '2027-01-01')).toThrow("wasn't changed")
    writeFileSync(join(dir, 'outside.md'), '# Out\n')
    symlinkSync(join(dir, 'outside.md'), join(vault, hubFile('Linked')))
    expect(() => service().setProjectDeadline('Linked', '2027-01-01')).toThrow("wasn't changed")
    expect(readFileSync(join(dir, 'outside.md'), 'utf8')).toBe('# Out\n')
    put(hubFile('Latin'), Buffer.from([0x23, 0x20, 0xe9, 0x0a]))
    expect(() => service().setProjectDeadline('Latin', '2027-01-01')).toThrow('not UTF-8')
  })

  it('counts the past from the git history', async () => {
    const git = (date: string, ...args: string[]) => execFileSync('git', ['-C', vault, '-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', ...args], { env: { ...process.env, GIT_COMMITTER_DATE: date, GIT_AUTHOR_DATE: date } })
    put(TODOS_FILE, '# Todos\n## Garden\n- [ ] One ~2h\n- [ ] Two\n')
    expect((await service().projectHistory('Garden', NOW))!.git).toBe(false)
    git('2026-11-01T10:00:00', 'init', '-q')
    git('2026-12-01T10:00:00', 'add', '-A')
    git('2026-12-01T10:00:00', 'commit', '-qm', 'one')
    put(TODOS_FILE, '# Todos\n## Garden\n- [ ] Two\n- [ ] Parent ~5h\n  - [ ] Part ~1h\n- [-] Dropped\n')
    put(`${ARCHIVE_DIR}/done-2026.md`, '# Done\n## 2026-12-20\n### Garden\n- [x] One ~2h\n')
    const history = (await service().projectHistory('Garden', NOW))!
    expect(history.git).toBe(true)
    expect(history.points).toHaveLength(8)
    expect(history.points[3]).toMatchObject({ total: 0 })
    expect(history.points[5]).toEqual({ total: 2, done: 0, totalMin: 120, doneMin: 0, unestimated: 1 })
    expect(history.points[7]).toEqual({ total: 4, done: 1, totalMin: 180, doneMin: 120, unestimated: 1, undated: 0, undatedMin: 0 })
    expect(await service().projectHistory('Nothing', NOW)).toBeNull()
  })
})

describe('chart numbers', () => {
  const history = (scope: number[], done: number[]): ProjectHistory => ({ git: true, points: scope.map((total, i) => ({ total, done: done[i], totalMin: total * 60, doneMin: done[i] * 60, unestimated: 0 })) })
  const due = { day: '2027-01-05', label: 'Launch' }

  it('forecasts at the pace of the last four weeks', () => {
    const f = burnUp(history([0, 0, 10, 10, 12, 12, 14, 16], [0, 0, 0, 1, 2, 3, 4, 5]), 'tasks', due, NOW)
    expect(f).toMatchObject({ state: 'forecast', pace: 1, weeks: 4, finish: '2027-03-09', late: 63 })
  })

  it('says when it cannot forecast', () => {
    const at = (scope: number[], done: number[]) => burnUp(history(scope, done), 'hours', undefined, NOW).state
    expect(at([0, 0, 0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0, 0, 0])).toBe('empty')
    expect(burnUp(history([0, 0, 0, 0, 0, 0, 2, 3], [0, 0, 0, 0, 0, 0, 0, 1]), 'tasks', undefined, NOW)).toMatchObject({ state: 'short', history: 2 })
    expect(at([2, 2, 2, 2, 2, 2, 2, 2], [1, 1, 1, 1, 1, 1, 1, 1])).toBe('idle')
    expect(at([2, 2, 2, 2, 2, 2, 2, 2], [0, 0, 0, 0, 0, 0, 1, 2])).toBe('finished')
  })

  it('counts tasks, not estimated hours, for presence and history', () => {
    const points = [1, 2, 2, 2].map((total) => ({ total, done: 0, totalMin: 0, doneMin: 0, unestimated: total }))
    expect(burnUp({ git: true, points }, 'hours', undefined, NOW)).toMatchObject({ state: 'unestimated', first: 0, history: 4 })
  })

  it('keeps finished tasks without a date out of the pace', () => {
    const points = [1, 2, 3].map((done) => ({ total: done, done, totalMin: 0, doneMin: 0, unestimated: 0, recorded: true }))
    const now = { total: 10, done: 8, totalMin: 0, doneMin: 0, unestimated: 10, undated: 4 }
    expect(burnUp({ git: false, points: [...points, now] }, 'tasks', undefined, NOW)).toMatchObject({ state: 'forecast', pace: 1, known: 3 })
  })

  it('dates finished tasks without git history from the check-offs and the archive', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'records-'))
    const put = (path: string, text: string) => {
      mkdirSync(dirname(join(dir, path)), { recursive: true })
      writeFileSync(join(dir, path), text)
    }
    put(hubFile('Garden'), '# Garden\n')
    put(TODOS_FILE, '# Todos\n## Garden\n- [ ] Open\n- [x] Undated\n')
    put(`${ARCHIVE_DIR}/done-2026.md`, '# Done\n## 2026-12-01 (2026-W49)\n### Garden\n- [x] One ~2h\n')
    const service = new VaultService(dir, () => false, () => {})
    const history = (await service.projectHistory('Garden', NOW))!
    expect(history.points[3]).toMatchObject({ done: 0, recorded: true })
    expect(history.points[6]).toMatchObject({ total: 1, done: 1, doneMin: 120, recorded: true })
    expect(history.points[7]).toMatchObject({ total: 3, done: 2, undated: 1 })
    const days = workedDays({ vault: service.state() }, service.dashboards().projects[0], 16, NOW)
    expect([days.worked, days.fromArchive, days.days.find((d) => d.day === '2026-12-01')?.done]).toEqual([1, 1, 1])
    rmSync(dir, { recursive: true, force: true })
  })

  it('dates same-titled tasks by their ids, not their titles', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'records-'))
    const put = (path: string, text: string) => {
      mkdirSync(dirname(join(dir, path)), { recursive: true })
      writeFileSync(join(dir, path), text)
    }
    put(hubFile('Garden'), '# Garden\n')
    put(TODOS_FILE, '# Todos\n## Garden\n- [ ] Open\n')
    put(`${ARCHIVE_DIR}/done-2026.md`, '# Done\n## 2026-12-20\n### Garden › Beds\n- [x] Review ~8h\n### Garden › Paths\n- [x] Review ~1h\n')
    // The ids the two had in the task list. Beds was checked off long ago, Paths this month.
    const [beds, paths] = tasksOf('### Beds\n- [x] Review\n### Paths\n- [x] Review\n').map((t) => t.id)
    const off = (day: string, id: string) => `  - blockId: "done:${day}:${id}"\n    date: "${day}"\n    category: work\n    title: "✓ Review"\n    start: "${day}T10:00:00Z"\n    plannedMin: 30\n    actualMin: 30\n    status: done\n    taskIds: ["${id}"]\n`
    put(weeklyFile('2026-W50'), `\`\`\`yaml planner\nlog:\n${off('2026-12-10', paths)}\`\`\`\n`)
    put(weeklyFile('2026-W45'), `\`\`\`yaml planner\nlog:\n${off('2026-11-05', beds)}\`\`\`\n`)
    const service = new VaultService(dir, () => false, () => {})
    const history = (await service.projectHistory('Garden', NOW))!
    expect([history.points[1].doneMin, history.points[5].doneMin, history.points[6].doneMin]).toEqual([480, 540, 540])
    expect(service.dashboards().projects[0].archived!.map((t) => t.ids)).toEqual([[beds], [paths]])
    rmSync(dir, { recursive: true, force: true })
  })

  it('compares with the hub deadline, else the latest open due date', () => {
    const tasks = tasksOf('- [ ] A due:2027-01-10\n- [ ] B due:2027-02-01\n- [x] C due:2027-05-01\n')
    expect(compareWith(tasks, project())).toEqual({ day: '2027-02-01', label: 'B' })
    expect(compareWith(tasks, project({ deadline: '2027-04-01' }))?.day).toBe('2027-04-01')
    expect(compareWith([], project())).toBeUndefined()
  })

  it('lays out the runway with the estimated work left, counted once', () => {
    const tasks = tasksOf('- [ ] Late due:2026-12-20 ~1h\n- [ ] Parent due:2027-01-05 ~9h\n  - [ ] Part due:2027-01-02 ~2h\n- [ ] Bare due:2027-02-01\n')
    const r = runway(tasks, project(), NOW)
    expect(r.rows.map((x) => [x.title, x.days, x.minutes])).toEqual([['Late', -2, 60], ['Part', 11, 120], ['Parent', 14, 120], ['Bare', 41, null]])
    expect([r.overdue, r.minutes]).toEqual([1, 180])
  })

  it('adds up planned and logged time per week, and the days worked', () => {
    const tasks = tasksOf('- [ ] A\n')
    const taskIds = [tasks[0].id]
    const block = (blockId: string, start: string, end: string) => ({ blockId, category: 'work', title: 'A', start, end, taskIds })
    const log = (blockId: string, start: string, plannedMin: number, actualMin: number) => ({ blockId, date: start.slice(0, 10), category: 'work', title: 'A', start, plannedMin, actualMin, status: 'done' as const, taskIds })
    const weeks = {
      '2026-W51': { week: '2026-W51', pins: [block('b1', '2026-12-15T09:00:00', '2026-12-15T11:00:00'), block('log:x', '2026-12-16T09:00:00', '2026-12-16T10:00:00')], log: [log('b1', '2026-12-15T09:00:00', 120, 90), log('log:x', '2026-12-16T09:00:00', 60, 60)] },
      '2026-W52': { week: '2026-W52', pins: [], log: [log('done:2026-12-21:t', '2026-12-21T09:00:00', 30, 30)] }
    }
    const state = { vault: { tasks, weeks, sections: [] }, plan: { blocks: [{ id: 'b2', kind: 'proposed', start: '2026-12-23T09:00:00', end: '2026-12-23T10:00:00', chunks: [{ taskId: taskIds[0], minutes: 60 }] }] } } as never
    const rows = plannedLogged(state, project(), 8, NOW)
    expect(rows.slice(-2).map((w) => [w.monday, w.planned, w.logged])).toEqual([['2026-12-14', 120, 150], ['2026-12-21', 60, 30]])
    const days = workedDays(state, project(), 16, NOW)
    expect(days.days).toHaveLength(15 * 7 + 2)
    expect(days.worked).toBe(3)
    expect(days.days.at(-2)).toMatchObject({ day: '2026-12-21', done: 1, level: 1 })
    expect(days.gap).toBe(4)
  })
})
