import { closeSync, constants, fstatSync, openSync, readFileSync, realpathSync } from 'node:fs'
import { isAbsolute, join, relative, sep } from 'node:path'
import { load } from 'js-yaml'
import { MAX_DASHBOARD_BYTES, checkDashboard, isProjectId, type DashboardRead } from '@shared/dashboard'
import { dashboardFile } from '@shared/paths'

/** Reads one project's spec. Symlinks are followed only while they stay inside the vault. */
export function readDashboard(vault: string, project: string, areas: string[]): DashboardRead {
  if (!isProjectId(project)) return { status: 'out_of_scope' }
  let text: string
  try {
    const root = realpathSync(vault)
    const path = realpathSync(join(root, dashboardFile(project)))
    const inside = relative(root, path)
    if (inside === '..' || inside.startsWith(`..${sep}`) || isAbsolute(inside)) return { status: 'out_of_scope' }
    // NONBLOCK: a pipe in the file's place must not hang the app.
    const file = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
    try {
      const stat = fstatSync(file)
      if (!stat.isFile()) return { status: 'invalid', reason: 'Not a file.' }
      if (stat.size > MAX_DASHBOARD_BYTES) return { status: 'invalid', reason: 'The file is too large.' }
      text = readFileSync(file, 'utf8')
    } finally {
      closeSync(file)
    }
  } catch (e) {
    const code = (e as NodeJS.ErrnoException).code
    return code === 'ENOENT' ? { status: 'absent' } : { status: 'invalid', reason: `The file can't be read (${code}).` }
  }
  try {
    return checkDashboard(load(text), areas)
  } catch {
    return { status: 'invalid', reason: 'Not valid YAML.' }
  }
}
