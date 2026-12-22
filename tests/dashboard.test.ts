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

const SPEC = 'version: 1\nproject: Sample\narea: work\nwidgets: [next-actions, deadlines]\n'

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
    expect(read()).toEqual({ status: 'ok', spec: { version: 1, label: 'Sample', area: 'work', widgets: ['next-actions', 'deadlines'] } })
    spec(readFileSync(join(__dirname, '../docs/dashboard.md'), 'utf8').match(/```yaml\n([\s\S]*?)```/)![1])
    expect(read().status).toBe('ok')
  })

  it('is absent without a file', () => {
    expect(read()).toEqual({ status: 'absent' })
  })

  it.each([
    ['empty', ''],
    ['not YAML', 'widgets: ['],
    ['not a mapping', '- next-actions'],
    ['unknown setting', `${SPEC}script: x`],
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

  it('refuses a folder in the file\'s place', () => {
    mkdirSync(join(vault, dashboardFile('sample')), { recursive: true })
    expect(read().status).toBe('invalid')
  })

  it('refuses ids that are paths', () => {
    put(join(dir, 'outside.yaml'), SPEC)
    for (const id of ['../../../outside', 'a/b', '..', '.hidden', '']) expect(read(id)).toEqual({ status: 'out_of_scope' })
  })

  it('refuses a file or folder link that leaves the vault', () => {
    // A sibling whose name starts like the vault's is still outside.
    const outside = join(dir, 'vault-other', 'sample.yaml')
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
    put(join(dir, 'outside/sample.yaml'), SPEC)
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
    put(join(vault, 'kept/spec.yaml'), SPEC)
    link(join(vault, 'kept/spec.yaml'), join(vault, dashboardFile('sample')))
    link(vault, join(dir, 'alias'))
    vault = join(dir, 'alias')
    expect(read().status).toBe('ok')
  })
})
