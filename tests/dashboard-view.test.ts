import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { AppState } from '@shared/api'
import type { DashboardSpec } from '@shared/dashboard'
import { dueText, isOverdue } from '@shared/deadline'
import { TODOS_FILE, dashboardFile } from '@shared/paths'
import { VaultService } from '../electron/main/vault/service'
import { deadlines, nextActions, projectTasks } from '../src/lib/dashboard'

const spec: DashboardSpec = { version: 1, label: 'Sample', area: 'work', widgets: ['next-actions', 'deadlines'] }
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
    const none = { ...spec, label: 'Nothing here' }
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

  it('lists every spec file with its freshness, errors included', () => {
    expect(service().dashboards().projects).toEqual([])
    put(dashboardFile('sample'), 'version: 1\nproject: Sample\narea: work\nwidgets: [deadlines]\n')
    put(dashboardFile('broken'), 'version: 2\n')
    const list = service().dashboards()
    expect(list.projects.map((p) => [p.id, p.read.status])).toEqual([['broken', 'invalid'], ['sample', 'ok']])
    expect(Date.parse(list.readAt)).not.toBeNaN()
    expect(Date.parse(list.tasksChangedAt!)).not.toBeNaN()
  })
})
