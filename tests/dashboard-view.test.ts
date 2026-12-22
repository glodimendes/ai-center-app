import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { AppState } from '@shared/api'
import { isProjectResult } from '@shared/dashboard'
import { dueText, isOverdue } from '@shared/deadline'
import { PROJECTS_DIR, TODOS_FILE } from '@shared/paths'
import { VaultService } from '../electron/main/vault/service'
import { deadlines, loggedMinutes, nextActions, projectTasks } from '../src/lib/dashboard'

const spec = { headings: ['sample'], area: 'work' }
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
    const none = { ...spec, headings: ['nothing-here'] }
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

  it('takes every area when none is named, and sums the time logged on the project\'s tasks', () => {
    const { tasks } = state().vault
    expect(titles(projectTasks(tasks, { headings: ['sample'] }))).toContain('Wrong area')
    const id = (title: string) => tasks.find((t) => t.title === title)!.id
    const log = (taskIds: string[], actualMin: number, status = 'done') => ({ taskIds, actualMin, status })
    const weeks = { w: { log: [log([id('Finished')], 30), log([id('Urgent one'), id('Elsewhere')], 45, 'partial'), log([id('Elsewhere')], 60), log([id('Parent')], 90, 'skipped')] } }
    expect(loggedMinutes(weeks as never, tasks, spec)).toBe(75)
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
    expect(list.projects[0].results.map((r) => r.title)).toEqual(['bb', 'a'])
    expect(isProjectResult({ ref: 'sample/1' }, 'sample')).toBe(true)
    expect(Date.parse(list.readAt)).not.toBeNaN()
    expect(Date.parse(list.tasksChangedAt!)).not.toBeNaN()
  })
})
