import { appendFileSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PREFERENCES_FILE, TODOS_FILE, dashboardFile } from '@shared/paths'
import { DASHBOARD_WIDGETS, inProject } from '@shared/dashboard'
import { parseTasks } from '../electron/main/vault/parser'
import { DEFAULT_PREFERENCES } from '../electron/main/vault/preferences'
import { VaultService } from '../electron/main/vault/service'

// Lets a test change the files between two steps of one read.
const race = vi.hoisted(() => ({ beforeOpen: undefined as (() => void) | undefined, afterStat: undefined as (() => void) | undefined }))
vi.mock('node:fs', async (original) => {
  const fs = await original<typeof import('node:fs')>()
  const once = (step: keyof typeof race) => {
    const run = race[step]
    race[step] = undefined
    run?.()
  }
  return {
    ...fs,
    openSync: (...args: Parameters<typeof fs.openSync>) => (once('beforeOpen'), fs.openSync(...args)),
    fstatSync: (fd: number) => {
      const stat = fs.fstatSync(fd)
      once('afterStat')
      return stat
    }
  }
})

const ALL = [...DASHBOARD_WIDGETS]
const SPEC = '---\nversion: 1\nproject: Sample\narea: work\nwidgets: [next-actions, deadlines]\n---\n'

describe('project dashboard specs', () => {
  let dir: string
  let vault: string
  const put = (path: string, text: string) => {
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, text)
  }
  const spec = (text: string) => put(join(vault, dashboardFile('sample')), text)
  const link = (target: string, path: string) => {
    mkdirSync(dirname(path), { recursive: true })
    symlinkSync(target, path)
  }
  const read = (project = 'sample') => new VaultService(vault, () => false, () => {}).dashboard(project)

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'dashboard-'))
    vault = join(dir, 'vault')
    mkdirSync(vault)
  })
  afterEach(() => rmSync(dir, { recursive: true, force: true }))

  it('reads a spec, and the documented example', () => {
    spec(SPEC)
    expect(read()).toEqual({ status: 'ok', spec: { version: 1, project: 'Sample', area: 'work', widgets: ['next-actions', 'deadlines'] } })
    spec(readFileSync(join(__dirname, '../docs/dashboard.md'), 'utf8').match(/```markdown\n([\s\S]*?)```/)![1])
    expect(read().status).toBe('ok')
  })

  const todos = (...headings: string[]) => put(join(vault, TODOS_FILE), `## Work\n\n${headings.map((h) => `### ${h}\n\n- [ ] In ${h}\n`).join('\n')}`)
  const list = () => new VaultService(vault, () => false, () => {}).dashboards().projects
  const claim = (id: string, ...headings: string[]) => put(join(vault, dashboardFile(id)), `---\nversion: 1\nheadings: ${JSON.stringify(headings)}\n---\n`)

  it('shows a heading on none of the projects whose name or title match it, until one names it', () => {
    put(join(vault, 'projects/garden.md'), '# Workshop\n')
    put(join(vault, 'projects/workshop.md'), '# Workshop\n')
    todos('Workshop')
    expect(list().map((p) => [p.headings, p.headingProblems])).toEqual([
      [[], ['Heading Work › Workshop is also claimed by workshop.']],
      [[], ['Heading Work › Workshop is also claimed by garden.']]
    ])
    claim('garden', 'Workshop')
    expect(list().map((p) => [p.headings, p.headingProblems])).toEqual([[['work›workshop'], undefined], [[], ['Heading Work › Workshop is shown on garden.']]])
  })

  it('takes any heading a spec names, as a name or a full path, in place of the note\'s name and title', () => {
    put(join(vault, 'projects/bachelor-thesis.md'), '# Bachelor Thesis\n')
    put(join(vault, 'projects/training.md'), '# Training\n')
    todos('Thesis', '**TRAINING**', 'Bachelor Thesis')
    claim('bachelor-thesis', 'Work › Thesis', 'training')
    expect(list().map((p) => [p.headings, p.headingProblems])).toEqual([[['work›thesis', 'work›training'], undefined], [[], ['Heading Work › **TRAINING** is shown on bachelor-thesis.']]])
  })

  it('shows a heading two specs name on neither, and says which are missing', () => {
    for (const id of ['garden', 'workshop', 'shed']) put(join(vault, `projects/${id}.md`), `# ${id}\n`)
    todos('Shed', 'Tools')
    claim('garden', 'Shed', 'Nowhere')
    claim('workshop', 'Work › Shed', 'Tools')
    const [garden, shed, workshop] = list()
    expect(garden).toMatchObject({ headings: [], headingProblems: ['Heading Nowhere is not in your task list.', 'Heading Work › Shed is also claimed by workshop.'] })
    expect(shed).toMatchObject({ headings: [] })
    expect(shed.headingProblems).toEqual(['Heading Work › Shed is also claimed by garden, workshop.'])
    expect(workshop).toMatchObject({ headings: ['work›tools'], headingProblems: ['Heading Work › Shed is also claimed by garden.'] })
  })

  // Which projects each task shows on, by task title.
  const shownOn = (markdown: string) => {
    put(join(vault, TODOS_FILE), markdown)
    const service = new VaultService(vault, () => false, () => {})
    const projects = service.dashboards().projects
    const tasks = parseTasks(markdown, TODOS_FILE, DEFAULT_PREFERENCES.categories, new Date()).tasks
    return { projects, tasks: Object.fromEntries(tasks.map((t) => [t.title, projects.filter((p) => inProject(t, p)).map((p) => p.id)])) }
  }
  const NESTED = '## Work\n\n- [ ] Top\n\n### Launch\n\n- [ ] Mid\n\n#### Build\n\n- [ ] Deep\n'

  it('gives a task to the innermost claimed heading, three levels deep', () => {
    for (const id of ['a', 'b']) put(join(vault, `projects/${id}.md`), `# ${id}\n`)
    claim('a', 'Work')
    claim('b', 'Work › Launch')
    const { projects, tasks } = shownOn(NESTED)
    expect(tasks).toEqual({ Top: ['a'], Mid: ['b'], Deep: ['b'] })
    expect(projects.map((p) => p.headingProblems)).toEqual([['Heading Work › Launch is shown on b.'], undefined])
  })

  it('shows a disputed heading on no project, not on the one that owns the heading above', () => {
    for (const id of ['a', 'c']) put(join(vault, `projects/${id}.md`), `# ${id}\n`)
    claim('a', 'Work', 'Launch')
    claim('c', 'Launch')
    const { projects, tasks } = shownOn(NESTED)
    expect(tasks).toEqual({ Top: ['a'], Mid: [], Deep: [] })
    expect(projects.map((p) => p.headingProblems)).toEqual([['Heading Work › Launch is also claimed by c.'], ['Heading Work › Launch is also claimed by a.']])
  })

  it('tells the project above when others dispute a heading under it', () => {
    for (const id of ['a', 'b', 'c']) put(join(vault, `projects/${id}.md`), `# ${id}\n`)
    claim('a', 'Work')
    claim('b', 'Launch')
    claim('c', 'Launch')
    expect(shownOn(NESTED).projects[0].headingProblems).toEqual(['Heading Work › Launch is claimed by b, c, so it is shown on none.'])
  })

  it('is absent without a file', () => {
    expect(read()).toEqual({ status: 'absent' })
  })

  it.each([
    ['empty', ''],
    ['no frontmatter', 'version: 1'],
    ['unclosed frontmatter', '---\nversion: 1\n'],
    ['empty frontmatter', '---\n---\n'],
    ['not YAML', '---\nwidgets: [\n---\n'],
    ['not a mapping', '---\n- next-actions\n---\n'],
    ['unknown setting', SPEC.replace('version: 1', 'version: 1\nscript: x')],
    ['wrong version', SPEC.replace('version: 1', 'version: 2')],
    ['no label', SPEC.replace('project: Sample', 'project: " "')],
    ['two-line label', SPEC.replace('project: Sample', 'project: "a\\nb"')],
    ['long label', SPEC.replace('Sample', 'x'.repeat(81))],
    ['no headings', SPEC.replace('project: Sample', 'headings: []')],
    ['too many headings', SPEC.replace('project: Sample', `headings: [${Array(11).fill('a').join(', ')}]`)],
    ['heading not a list', SPEC.replace('project: Sample', 'headings: Sample')],
    ['empty part of a heading path', SPEC.replace('project: Sample', 'headings: ["Work ›"]')],
    ['unknown area', SPEC.replace('area: work', 'area: none')],
    ['unknown widget', SPEC.replace('deadlines', 'html')],
    ['repeated widget', SPEC.replace('deadlines', 'next-actions')],
    ['no widgets', SPEC.replace('[next-actions, deadlines]', '[]')],
    ['too large', `${SPEC}#${'x'.repeat(17 * 1024)}`]
  ])('refuses a malformed spec: %s', (_, text) => {
    spec(text)
    expect(read().status).toBe('invalid')
  })

  it('gives every hub a default dashboard with no file, and never counts a part as a project', () => {
    put(join(vault, 'projects/sample.md'), '# The Sample\n')
    put(join(vault, 'projects/sample/history.md'), '# The Sample: history\n')
    put(join(vault, 'projects/README.md'), '# Projects\n')
    const list = new VaultService(vault, () => false, () => {}).dashboards().projects
    expect(list).toEqual([{ id: 'sample', label: 'The Sample', headings: [], area: undefined, widgets: ALL, status: 'active', files: expect.any(Array), results: [], archived: [], timeIds: [] }])
  })

  it('takes the spec from the sample project, and falls back to the default when it is malformed', () => {
    for (const rel of ['projects/garden.md', dashboardFile('garden')]) put(join(vault, rel), readFileSync(join(__dirname, 'sample', rel), 'utf8'))
    const only = () => new VaultService(vault, () => false, () => {}).dashboards().projects[0]
    expect(only()).toMatchObject({ label: 'Garden', headings: [], area: 'work', widgets: ['deadlines', 'next-actions'] })
    expect(only().problem).toBeUndefined()
    put(join(vault, dashboardFile('garden')), '---\nversion: 2\n---\n')
    expect(only()).toMatchObject({ label: 'Sample Garden', headings: [], widgets: ALL, problem: 'version must be 1.' })
  })

  it('lists no projects from a folder that leaves the vault', () => {
    put(join(dir, 'outside/sample.md'), '# Sample\n')
    link(join(dir, 'outside'), join(vault, 'projects'))
    expect(new VaultService(vault, () => false, () => {}).dashboards().projects).toEqual([])
  })

  it('refuses a folder in the file\'s place', () => {
    mkdirSync(join(vault, dashboardFile('sample')), { recursive: true })
    expect(read().status).toBe('invalid')
  })

  it('refuses ids that are paths', () => {
    put(join(dir, 'outside/dashboard.md'), SPEC)
    for (const id of ['../../outside', 'a/b', 'a\\b', '..', '.hidden', '']) expect(read(id)).toEqual({ status: 'out_of_scope' })
  })

  it('refuses a file or folder link that leaves the vault', () => {
    // A sibling whose name starts like the vault's is still outside.
    const outside = join(dir, 'vault-other', 'dashboard.md')
    put(outside, SPEC)
    link(outside, join(vault, dashboardFile('sample')))
    expect(read()).toEqual({ status: 'out_of_scope' })
    rmSync(join(vault, 'projects'), { recursive: true })
    link(dirname(outside), dirname(join(vault, dashboardFile('sample'))))
    expect(read()).toEqual({ status: 'out_of_scope' })
  })

  it('takes no areas from a preferences file outside the vault', () => {
    const outside = join(dir, 'preferences.md')
    put(outside, '---\ncategories:\n  - key: elsewhere\n---\n')
    link(outside, join(vault, PREFERENCES_FILE))
    spec(SPEC.replace('area: work', 'area: elsewhere'))
    expect(read().status).toBe('invalid')
  })

  it.runIf(process.platform === 'darwin')('refuses a folder swapped for an outside link after the check', () => {
    spec(SPEC)
    put(join(dir, 'outside/dashboard.md'), SPEC)
    const folder = dirname(join(vault, dashboardFile('sample')))
    race.beforeOpen = () => {
      renameSync(folder, join(dir, 'moved'))
      symlinkSync(join(dir, 'outside'), folder)
    }
    expect(read()).toEqual({ status: 'invalid', reason: "The file can't be read (ELOOP)." })
  })

  it('stops at the limit when the file grows after it was opened', () => {
    spec(SPEC)
    race.afterStat = () => appendFileSync(join(vault, dashboardFile('sample')), `#${'x'.repeat(17 * 1024)}`)
    expect(read()).toEqual({ status: 'invalid', reason: 'The file is too large.' })
  })

  it('follows a link inside the vault, also when the vault itself is linked', () => {
    put(join(vault, 'kept/spec.md'), SPEC)
    link(join(vault, 'kept/spec.md'), join(vault, dashboardFile('sample')))
    link(vault, join(dir, 'alias'))
    vault = join(dir, 'alias')
    expect(read().status).toBe('ok')
  })
})
