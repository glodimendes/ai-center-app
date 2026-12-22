import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { dashboardFile } from '@shared/paths'
import { VaultService } from '../electron/main/vault/service'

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

  it('follows a link inside the vault, also when the vault itself is linked', () => {
    put(join(vault, 'kept/spec.yaml'), SPEC)
    link(join(vault, 'kept/spec.yaml'), join(vault, dashboardFile('sample')))
    link(vault, join(dir, 'alias'))
    vault = join(dir, 'alias')
    expect(read().status).toBe('ok')
  })
})
