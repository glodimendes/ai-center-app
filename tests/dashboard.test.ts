import { appendFileSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PREFERENCES_FILE, dashboardFile } from '@shared/paths'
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

  it("keeps a spec inside its project's own headings", () => {
    put(join(vault, 'projects/garden.md'), '# Sample Garden\n')
    put(join(vault, 'projects/workshop.md'), '# Workshop\n')
    put(join(vault, dashboardFile('garden')), '---\nversion: 1\nproject: Workshop\n---\n')
    const garden = () => new VaultService(vault, () => false, () => {}).dashboards().projects[0]
    expect(garden()).toMatchObject({ label: 'Sample Garden', headings: ['garden', 'sample-garden'], problem: "project must be the note's file name or its title." })
    put(join(vault, dashboardFile('garden')), '---\nversion: 1\nproject: sample garden\n---\n')
    expect(garden()).toMatchObject({ label: 'sample garden', headings: ['sample-garden'] })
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
    expect(list).toEqual([{ id: 'sample', label: 'The Sample', headings: ['sample', 'the-sample'], area: undefined, widgets: ['next-actions', 'deadlines', 'results', 'time'], results: [], archived: [], timeIds: [] }])
  })

  it('takes the spec from the sample project, and falls back to the default when it is malformed', () => {
    for (const rel of ['projects/garden.md', dashboardFile('garden')]) put(join(vault, rel), readFileSync(join(__dirname, 'sample', rel), 'utf8'))
    const only = () => new VaultService(vault, () => false, () => {}).dashboards().projects[0]
    expect(only()).toMatchObject({ label: 'Garden', headings: ['garden'], area: 'work', widgets: ['deadlines', 'next-actions'] })
    expect(only().problem).toBeUndefined()
    put(join(vault, dashboardFile('garden')), '---\nversion: 2\n---\n')
    expect(only()).toMatchObject({ label: 'Sample Garden', headings: ['garden', 'sample-garden'], widgets: ['next-actions', 'deadlines', 'results', 'time'], problem: 'version must be 1.' })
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
