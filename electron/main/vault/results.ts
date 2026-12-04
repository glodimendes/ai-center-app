import { dump, load } from 'js-yaml'
import type { ResultItem, ResultStatus } from '@shared/feed'

// A result an outside tool posted: one app-owned Markdown file under AGENT_OUTPUT_DIR, so it stays
// readable in Obsidian and by other AI tools. Only files with the `aicenter: result` marker count.

const FRONT_RE = /^---\n([\s\S]*?)\n---\n?/

const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])

export function serializeResult(r: Omit<ResultItem, 'path'>): string {
  const front = { aicenter: 'result', source: r.source, title: r.title, ...(r.kind ? { kind: r.kind } : {}), ...(r.ref ? { ref: r.ref } : {}), status: r.status, created: r.created, files: r.files, suggested_tasks: r.tasks }
  return `---\n${dump(front, { lineWidth: -1 })}---\n\n# ${r.title}\n\n${r.summary.trim()}\n`
}

export function parseResult(path: string, text: string): ResultItem | null {
  const m = text.match(FRONT_RE)
  if (!m) return null
  let f: Record<string, unknown>
  try {
    f = load(m[1]) as Record<string, unknown>
  } catch {
    return null
  }
  if (f?.aicenter !== 'result') return null
  const status: ResultStatus = f.status === 'done' || f.status === 'dismissed' ? f.status : 'new'
  return {
    path,
    source: String(f.source ?? 'unknown'),
    title: String(f.title ?? path),
    kind: typeof f.kind === 'string' ? f.kind : undefined,
    ...(typeof f.ref === 'string' ? { ref: f.ref } : {}),
    status,
    created: String(f.created ?? ''),
    files: strings(f.files),
    tasks: strings(f.suggested_tasks),
    summary: text.slice(m[0].length).replace(/^\s*# .*\n/, '').trim()
  }
}

/** Changes the status or suggested tasks of a result file, leaving its body as it is. */
export function patchResult(text: string, patch: { status?: ResultStatus; tasks?: string[] }): string {
  const m = text.match(FRONT_RE)
  if (!m) return text
  const front = load(m[1]) as Record<string, unknown>
  if (patch.status) front.status = patch.status
  if (patch.tasks) front.suggested_tasks = patch.tasks
  return `---\n${dump(front, { lineWidth: -1 })}---\n${text.slice(m[0].length)}`
}
