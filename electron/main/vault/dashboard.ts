import { closeSync, constants, fstatSync, openSync, readSync, realpathSync } from 'node:fs'
import { isAbsolute, join, relative, sep } from 'node:path'
import { load } from 'js-yaml'
import { MAX_DASHBOARD_BYTES, checkDashboard, isProjectId, type DashboardRead } from '@shared/dashboard'
import { PREFERENCES_FILE, dashboardFile } from '@shared/paths'
import { DEFAULT_PREFERENCES, parsePreferences } from './preferences'

const MAX_PREFERENCES_BYTES = 1024 * 1024
// macOS O_NOFOLLOW_ANY (not in Node's constants): no part of the path may be a link, so a folder swapped for one
// after the containment check fails to open.
const NO_LINKS = process.platform === 'darwin' ? 0x20000000 : constants.O_NOFOLLOW

type Refused = Extract<DashboardRead, { status: 'absent' | 'out_of_scope' | 'invalid' }>

/** A vault file of at most `max` bytes. Symlinks are followed only while they stay inside the vault. */
function readInside(vault: string, rel: string, max: number): string | Refused {
  try {
    const root = realpathSync(vault)
    const path = realpathSync(join(root, rel))
    const inside = relative(root, path)
    if (inside === '..' || inside.startsWith(`..${sep}`) || isAbsolute(inside)) return { status: 'out_of_scope' }
    // NONBLOCK: a pipe in the file's place must not hang the app.
    const file = openSync(path, constants.O_RDONLY | constants.O_NONBLOCK | NO_LINKS)
    try {
      if (!fstatSync(file).isFile()) return { status: 'invalid', reason: 'Not a file.' }
      // One byte over the limit, counted while reading: the file can grow after any size check.
      const buffer = Buffer.alloc(max + 1)
      let length = 0
      let n = 0
      do {
        n = readSync(file, buffer, length, buffer.length - length, null)
        length += n
      } while (n && length < buffer.length)
      return length > max ? { status: 'invalid', reason: 'The file is too large.' } : buffer.toString('utf8', 0, length)
    } finally {
      closeSync(file)
    }
  } catch (e) {
    const code = (e as NodeJS.ErrnoException).code
    return code === 'ENOENT' ? { status: 'absent' } : { status: 'invalid', reason: `The file can't be read (${code}).` }
  }
}

/** Reads one project's spec and checks it against the user's areas. */
export function readDashboard(vault: string, project: string): DashboardRead {
  if (!isProjectId(project)) return { status: 'out_of_scope' }
  const text = readInside(vault, dashboardFile(project), MAX_DASHBOARD_BYTES)
  if (typeof text !== 'string') return text
  const prefs = readInside(vault, PREFERENCES_FILE, MAX_PREFERENCES_BYTES)
  if (typeof prefs !== 'string' && prefs.status !== 'absent') return { status: 'invalid', reason: "Your areas can't be read from the preferences file." }
  let areas: string[]
  try {
    areas = (typeof prefs === 'string' ? parsePreferences(prefs) : DEFAULT_PREFERENCES).categories.map((c) => c.key)
  } catch {
    return { status: 'invalid', reason: "Your areas can't be read from the preferences file." }
  }
  try {
    return checkDashboard(load(text), areas)
  } catch {
    return { status: 'invalid', reason: 'Not valid YAML.' }
  }
}
