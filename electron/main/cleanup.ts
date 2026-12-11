import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { AGENT_OUTPUT_DIR, BRIEFS_DIR, METRICS_DIR } from '@shared/paths'
import { isStale, validDay, type CleanupFile, type Retention } from '@shared/cleanup'
import { parseResult } from './vault/results'

// Housekeeping for what the app wrote itself: briefs, results you have dealt with and its usage log. Only these
// three places are ever looked at; no user-written file is. No Electron imports.

export interface Roots {
  vault: string
  data: string
}
/** A deleted file, kept in memory until the next cleanup so Undo can put it back exactly. */
export interface Held {
  where: CleanupFile['where']
  path: string
  content: Buffer
}

const DATE_FILE = (ext: string) => new RegExp(`^(\\d{4}-\\d{2}-\\d{2})\\.${ext}$`)
const files = (dir: string) => (existsSync(dir) ? readdirSync(dir, { withFileTypes: true }).filter((d) => d.isFile()).map((d) => d.name) : [])
const size = (p: string) => {
  const st = lstatSync(p)
  return st.isFile() ? st.size : -1
}

/** Every file older than its retention. A file whose age can't be told is never listed. */
export function scanCleanup(roots: Roots, today: string, keep: Retention): CleanupFile[] {
  const out: CleanupFile[] = []
  const add = (where: CleanupFile['where'], path: string, area: CleanupFile['area'], day: string, days: number) => {
    const bytes = size(join(roots[where], path))
    if (bytes >= 0 && validDay(day) && isStale(day, today, days)) out.push({ where, path, area, day, bytes })
  }
  for (const f of files(join(roots.vault, BRIEFS_DIR))) {
    const m = f.match(DATE_FILE('md'))
    if (m) add('vault', `${BRIEFS_DIR}/${f}`, 'briefs', m[1], keep.briefs)
  }
  const results = join(roots.vault, AGENT_OUTPUT_DIR)
  if (existsSync(results))
    for (const d of readdirSync(results, { withFileTypes: true })) {
      if (!d.isDirectory()) continue
      for (const f of files(join(results, d.name))) {
        if (!f.endsWith('.md')) continue
        const path = `${AGENT_OUTPUT_DIR}/${d.name}/${f}`
        const r = parseResult(path, readFileSync(join(roots.vault, path), 'utf8'))
        // One still waiting in the feed isn't old news, whatever its age.
        const day = validDay(r?.created.slice(0, 10))
        if (r && r.status !== 'new' && day) add('vault', path, 'results', day, keep.results)
      }
    }
  for (const f of files(join(roots.data, METRICS_DIR))) {
    const m = f.match(DATE_FILE('jsonl'))
    if (m) add('data', `${METRICS_DIR}/${f}`, 'data', m[1], keep.data)
  }
  return out.sort((a, b) => a.area.localeCompare(b.area) || a.path.localeCompare(b.path))
}

/** Deletes exactly these files (callers pass what scanCleanup just returned). */
export function applyCleanup(roots: Roots, list: CleanupFile[]): Held[] {
  const held: Held[] = []
  for (const f of list) {
    const p = join(roots[f.where], f.path)
    try {
      const content = readFileSync(p)
      unlinkSync(p)
      held.push({ where: f.where, path: f.path, content })
    } catch {
      /* gone or locked since the preview: it stays out of the result */
    }
  }
  return held
}

/** Puts files back. A file that exists again meanwhile is left as it is. Returns those restored. */
export function undoCleanup(roots: Roots, held: Held[]): Held[] {
  const back: Held[] = []
  for (const h of held) {
    const p = join(roots[h.where], h.path)
    if (existsSync(p)) continue
    mkdirSync(dirname(p), { recursive: true })
    writeFileSync(p, h.content)
    back.push(h)
  }
  return back
}
