import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { AppState } from '@shared/api'
import { resultProject } from '@shared/dashboard'
import { dueText, isOverdue } from '@shared/deadline'
import { PROJECTS_DIR, TODOS_FILE, archiveFile } from '@shared/paths'
import { VaultService } from '../electron/main/vault/service'
import { deadlines, nextActions, progress, projectProposals, projectTasks, weeklyMinutes } from '../src/lib/dashboard'

const spec = { headings: ['work›sample'], area: 'work' }
// Tests run in Europe/Zurich.
const TODOS = `## Work

### Sample

- [ ] Parent due:2026-12-24
  - [ ] Child **kept** as written
- [ ] Urgent one !urgent
- [ ] Later postpone:2027-01-05
- [x] Finished due:2026-12-01
- [ ] Tokyo due:2026-12-22 tz:Asia/Tokyo
- [ ] Home date due:2026-12-22

### Other

- [ ] Elsewhere due:2026-12-20

## Personal

### Sample

- [ ] Wrong area due:2026-12-20
`

describe('project dashboard view', () => {
  let vault: string
  const put = (rel: string, text: string) => {
    mkdirSync(dirname(join(vault, rel)), { recursive: true })
    writeFileSync(join(vault, rel), text)
  }
  const service = () => new VaultService(vault, () => false, () => {})
  const state = () => ({ vault: service().state(), plan: { taskFinish: {} } }) as unknown as AppState
  const titles = (tasks: { title: string }[]) => tasks.map((t) => t.title)

  beforeEach(() => {
    vault = mkdtempSync(join(tmpdir(), 'dashboard-view-'))
    put(TODOS_FILE, TODOS)
  })
  afterEach(() => rmSync(vault, { recursive: true, force: true }))

  it('keeps to the project: its area and heading, open tasks only, text verbatim', () => {
    const s = state()
    expect(titles(projectTasks(s.vault.tasks, spec))).toEqual(['Parent', 'Child **kept** as written', 'Urgent one', 'Later', 'Tokyo', 'Home date'])
    const next = titles(nextActions(s, spec, new Date(2026, 11, 22, 10)))
    expect(next[0]).toBe('Urgent one')
    expect(next).toContain('Child **kept** as written')
    expect(next).not.toContain('Parent')
    expect(next).not.toContain('Later')
  })

  it('is empty for a project without tasks', () => {
    const none = { ...spec, headings: ['work›nothing-here'] }
    expect(nextActions(state(), none)).toEqual([])
    expect(deadlines(state().vault.tasks, none)).toEqual([])
  })

  it('orders and marks deadlines by when they end in their zone', () => {
    const list = deadlines(state().vault.tasks, spec)
    // The inherited date isn't repeated; Tokyo's 22nd ends at 16:00 here, before the local one.
    expect(titles(list)).toEqual(['Tokyo', 'Home date', 'Parent'])
    const evening = new Date(2026, 11, 22, 17).getTime()
    expect(list.map((t) => isOverdue(t, evening))).toEqual([true, false, false])
    expect(dueText(list[0])).toBe('2026-12-22, ends 16:00 here')
  })

  it('takes every area when none is named', () => {
    expect(titles(projectTasks(state().vault.tasks, { headings: ['work›sample', 'personal›sample'] }))).toContain('Wrong area')
  })

  it('counts checked tasks of all, archived ones included and canceled ones not', () => {
    put(`${PROJECTS_DIR}/sample.md`, '# Sample\n')
    put(TODOS_FILE, TODOS.replace('- [ ] Urgent one', '- [-] Dropped\n- [ ] Urgent one'))
    put(archiveFile('2026'), '# Done tasks 2026\n\n## 2026-12-14 (2026-W51)\n\n### Work › Sample\n\n- [x] Old one\n  - [x] Old part\n- [-] Old dropped\n\n### Work › Other\n\n- [x] Not ours\n')
    const { archived } = service().dashboards().projects[0]
    expect(progress(state().vault.tasks, spec, archived)).toEqual({ done: 3, total: 9 })
    expect(progress([], spec, [])).toEqual({ done: 0, total: 0 })
  })

  it('sums logged time for this week and the 4 before, keeping tasks that were archived', () => {
    put(`${PROJECTS_DIR}/sample.md`, '# Sample\n')
    const before = state().vault.tasks
    const id = (title: string) => before.find((t) => t.title === title)!.id
    const log = (taskIds: string[], actualMin: number, start = '2026-12-22T09:00:00', status = 'done') => ({ taskIds, actualMin, start, status })
    const weeks = { w: { log: [
      log([id('Finished')], 30, '2026-12-14T09:00:00'),
      log([id('Urgent one'), id('Elsewhere')], 45, '2026-12-22T09:00:00', 'partial'),
      log([id('Elsewhere')], 60),
      log([id('Parent')], 90, '2026-12-22T09:00:00', 'skipped'),
      log([id('Parent')], 15, '2026-11-20T09:00:00'),
      log([id('Parent')], 500, '2026-11-15T09:00:00')
    ] } }
    service().archiveDone(new Date(2026, 11, 22))
    const { timeIds } = service().dashboards().projects[0]
    const rows = weeklyMinutes(weeks as never, state().vault.tasks, spec, timeIds, new Date(2026, 11, 22, 12))
    expect(rows.map((r) => r.monday)).toEqual(['2026-12-21', '2026-12-14', '2026-12-07', '2026-11-30', '2026-11-23'])
    expect(rows.map((r) => r.minutes)).toEqual([45, 30, 0, 0, 0])
  })

  it('keeps the time of same-titled tasks when archiving renumbers them', () => {
    put(`${PROJECTS_DIR}/sample.md`, '# Sample\n')
    // The checked one is second, then first: either way both were logged under their old numbers.
    for (const tasks of ['- [ ] Twice\n- [x] Twice', '- [x] Twice\n- [ ] Twice']) {
      put(TODOS_FILE, `## Work\n\n### Sample\n\n${tasks}\n`)
      rmSync(join(vault, archiveFile('2026')), { force: true })
      const log = state().vault.tasks.map((t) => ({ taskIds: [t.id], actualMin: 20, start: '2026-12-22T09:00:00', status: 'done' }))
      service().archiveDone(new Date(2026, 11, 22))
      const { timeIds } = service().dashboards().projects[0]
      const rows = weeklyMinutes({ w: { log } } as never, state().vault.tasks, spec, timeIds, new Date(2026, 11, 22, 12))
      expect(rows[0].minutes).toBe(40)
    }
  })

  it('shows only the pending proposals meant for the project', () => {
    const proposal = (text: string, heading?: string, source = 'tool') => ({ id: text, vault, source, text, heading, createdAt: '2026-12-22T10:00:00' })
    const all = [proposal('full', 'Work › Sample'), proposal('name', 'sample'), proposal('source', undefined, 'Sample'), proposal('other area', 'Personal › Sample'), proposal('other', 'Other'), proposal('none')]
    const { sections } = state().vault
    expect(projectProposals(all, sections, { ...spec, id: 'sample' }).map((p) => p.text)).toEqual(['full', 'name', 'source'])
    expect(projectProposals([], sections, { ...spec, id: 'sample' })).toEqual([])
    // A bold heading in the task file is still found, so the area check applies to its section.
    const bold = sections.map((s) => ({ ...s, path: s.path.map((h) => `**${h}**`) }))
    expect(projectProposals(all, bold, { ...spec, id: 'sample' }).map((p) => p.text)).toEqual(['full', 'name', 'source'])
  })

  it('prefers a heading written like the proposal over a bold one found earlier', () => {
    put(TODOS_FILE, '## Personal\n\n### **Sample**\n\n## Work\n\n### Sample\n')
    const proposals = ['Sample', 'Work › Sample'].map((heading) => ({ id: heading, vault, source: 'tool', text: heading, heading, createdAt: '2026-12-22T10:00:00' }))
    const { sections } = state().vault
    expect(projectProposals(proposals, sections, { ...spec, id: 'sample' }).map((p) => p.text)).toEqual(['Sample', 'Work › Sample'])
    expect(projectProposals(proposals, sections, { headings: ['work›sample'], area: 'personal', id: 'sample' })).toEqual([])
  })

  it('shows a result on the one project with the longest id its ref starts with', () => {
    put(`${PROJECTS_DIR}/garden.md`, '# Garden\n')
    put(`${PROJECTS_DIR}/garden:indoor.md`, '# Indoor\n')
    const s = service()
    s.addResult('tool', 'report', { source: 'tool', title: 'report', ref: 'garden:indoor:report', status: 'new', created: '2026-12-22T10:00', files: [], tasks: [], summary: 'x' })
    expect(s.dashboards().projects.map((p) => [p.id, p.results.length])).toEqual([['garden', 0], ['garden:indoor', 1]])
  })

  it('lists each project with its latest results, matched by ref alone', () => {
    put(`${PROJECTS_DIR}/sample.md`, '# Sample\n')
    const s = service()
    const add = (title: string, ref?: string, source = 'tool', status: 'new' | 'done' | 'dismissed' = 'new') =>
      s.addResult(source, title, { source, title, ref, status, created: `2026-12-22T10:0${title.length % 10}`, files: [], tasks: [], summary: 'x' })
    add('a', 'sample')
    add('bb', 'Sample:note', 'tool', 'done')
    add('ccc', undefined, 'Sample')
    add('ffffff', 'workshop:report', 'sample')
    add('dddd', 'sample', 'tool', 'dismissed')
    add('eeeee', 'sample-other')
    const list = s.dashboards()
    expect(list.projects[0].results.map((r) => r.title).sort()).toEqual(['a', 'bb'])
    expect(resultProject('sample/1', ['sample'])).toBe('sample')
    expect(Date.parse(list.readAt)).not.toBeNaN()
    expect(Date.parse(list.tasksChangedAt!)).not.toBeNaN()
  })
})
