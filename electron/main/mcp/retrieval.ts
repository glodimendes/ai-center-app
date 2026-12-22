import { closeSync, constants, fstatSync, lstatSync, mkdtempSync, openSync, readFileSync, readdirSync, realpathSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { VAULT_SEARCH_PREFIX } from '@shared/paths'

type Args = Record<string, unknown>
type Heading = { heading: string; line: number; level: number }

const MAX_FILE_BYTES = 1024 * 1024
const MAX_SECTION = 8000

function integer(value: unknown, fallback: number, min: number, max: number) {
  if (value === undefined) return fallback
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < min) throw new Error('Expected a valid integer.')
  return Math.min(value, max)
}

function vaultPath(root: string, value: unknown, directory: boolean) {
  if (directory && value === undefined) return ''
  if (typeof value !== 'string' || !value || (!directory && !/\.md$/i.test(value))) throw new Error('Expected a vault-relative Markdown path or folder.')
  const parts = value.split('/')
  if (value.includes('\\') || value.includes('\0') || /^[a-z]:/i.test(value) || parts.some((part) => !part || part.startsWith('.'))) {
    throw new Error('Invalid vault-relative path.')
  }
  let current = root
  for (const [index, part] of parts.entries()) {
    current = join(current, part)
    const entry = lstatSync(current, { throwIfNoEntry: false })
    const wantDirectory = directory || index < parts.length - 1
    if (!entry || !(wantDirectory ? entry.isDirectory() : entry.isFile())) throw new Error('Vault path is missing or is not a regular file or folder.')
  }
  return value
}

function* markdownFiles(root: string, folder: string): Generator<string> {
  const entries = readdirSync(join(root, folder), { withFileTypes: true })
  entries.sort((a, b) => a.name < b.name ? -1 : Number(a.name > b.name))
  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue
    const path = join(folder, entry.name)
    if (entry.isDirectory()) yield* markdownFiles(root, path)
    if (entry.isFile() && /\.md$/i.test(entry.name)) yield path
  }
}

function document(root: string, path: string) {
  // Recheck discovered paths too, since editors can replace files after enumeration.
  vaultPath(root, path, false)
  const file = openSync(join(root, path), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK)
  let text: string
  try {
    const stat = fstatSync(file)
    if (!stat.isFile() || stat.size > MAX_FILE_BYTES) return null
    text = readFileSync(file, 'utf8')
  } finally {
    closeSync(file)
  }

  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/)
  const headings: Heading[] = []
  const frontmatterEnd = lines[0] === '---' ? lines.findIndex((line, i) => i > 0 && /^(---|\.\.\.)\s*$/.test(line)) : -1
  const headers: { hub?: string; openWhen?: string } = {}
  let fence = ''
  for (let index = frontmatterEnd + 1; index < lines.length; index++) {
    const line = lines[index]
    if (fence) {
      const close = /^ {0,3}(`+|~+)\s*$/.exec(line)?.[1]
      if (close?.startsWith(fence)) fence = ''
      continue
    }
    const open = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1]
    if (open) {
      fence = open
      continue
    }
    const match = /^ {0,3}(#{1,6})[ \t]+(.+)$/.exec(line)
    if (match) {
      const heading = match[2].replace(/[ \t]+#+[ \t]*$/, '').trim()
      if (heading) headings.push({ heading, line: index + 1, level: match[1].length })
    }
    if (headings.length <= 1) {
      if (line.startsWith('Hub:')) headers.hub ??= line.slice(4).trim()
      if (line.startsWith('Open when:')) headers.openWhen ??= line.slice(10).trim()
    }
  }
  return { headings, lines, headers }
}

export function vaultMap(vault: string, args: Args) {
  const root = realpathSync(vault)
  const folder = vaultPath(root, args.folder, true)
  const offset = integer(args.offset, 0, 0, Number.MAX_SAFE_INTEGER)
  const limit = integer(args.limit, 20, 1, 20)
  const files = []
  let index = 0
  for (const path of markdownFiles(root, folder)) {
    if (index++ < offset) continue
    if (files.length === limit) return { files, nextOffset: index - 1 }
    const doc = document(root, path)
    if (!doc) {
      files.push({ path, headings: [], truncated: true })
      continue
    }
    const { headings, headers } = doc
    files.push({
      path,
      headings: headings.slice(0, 20).map((entry) => ({ ...entry, heading: entry.heading.slice(0, 160) })),
      hub: headers.hub?.slice(0, 300),
      openWhen: headers.openWhen?.slice(0, 300),
      truncated: headings.length > 20 || headings.some((entry) => entry.heading.length > 160) ||
        (headers.hub?.length ?? 0) > 300 || (headers.openWhen?.length ?? 0) > 300
    })
  }
  return { files, nextOffset: null }
}

export function readSection(vault: string, args: Args) {
  const root = realpathSync(vault)
  const path = vaultPath(root, args.path, false)
  if (typeof args.heading !== 'string' || !args.heading.trim()) throw new Error('heading is required.')
  const doc = document(root, path)
  if (!doc) throw new Error('Markdown file exceeds the 1 MiB limit.')
  const line = integer(args.line, 0, 1, Number.MAX_SAFE_INTEGER)
  const matches = doc.headings.filter((entry) => (!line || entry.line === line) &&
    (entry.heading === args.heading || (line && entry.heading.slice(0, 160) === args.heading)))
  if (!matches.length) throw new Error('Heading not found.')
  if (matches.length > 1) throw new Error('Heading is repeated. Use its line from vault_map or search_vault.')
  const [entry] = matches
  const end = doc.headings.find((next) => next.line > entry.line && next.level <= entry.level)
  const markdown = doc.lines.slice(entry.line - 1, end ? end.line - 1 : undefined).join('\n').trimEnd()
  return { path, line: entry.line, markdown: markdown.slice(0, MAX_SECTION), truncated: markdown.length > MAX_SECTION }
}

export function sweepVaultSearch(dataDir: string) {
  for (const entry of readdirSync(dataDir, { withFileTypes: true })) {
    if (entry.isDirectory() && entry.name.startsWith(VAULT_SEARCH_PREFIX)) {
      rmSync(join(dataDir, entry.name), { recursive: true, force: true })
    }
  }
}

export function searchVault(vault: string, dataDir: string, args: Args) {
  if (typeof args.query !== 'string' || args.query.length > 200) throw new Error('query must be text of at most 200 characters.')
  const words = args.query.match(/[\p{L}\p{N}\p{M}]+/gu)
  if (!words) throw new Error('query must contain keywords.')
  const query = words.map((word) => `"${word}"`).join(' AND ')
  const limit = integer(args.limit, 10, 1, 20)
  const root = realpathSync(vault)
  const dir = mkdtempSync(join(dataDir, VAULT_SEARCH_PREFIX))
  try {
    const db = new DatabaseSync(join(dir, 'sections.sqlite'))
    try {
      db.exec('CREATE VIRTUAL TABLE sections USING fts5(heading, body, path UNINDEXED, line UNINDEXED); BEGIN')
      const insert = db.prepare('INSERT INTO sections VALUES (?, ?, ?, ?)')
      for (const path of markdownFiles(root, '')) {
        const doc = document(root, path)
        if (!doc) continue
        const firstHeading = doc.headings[0]
        const intro = doc.lines.slice(0, firstHeading && firstHeading.line - 1).join('\n').trim()
        if (intro) insert.run('', intro, path, 1)
        // Index each body once, independently of its parents.
        for (const [index, entry] of doc.headings.entries()) {
          const end = doc.headings[index + 1]
          insert.run(entry.heading, doc.lines.slice(entry.line, end ? end.line - 1 : undefined).join('\n').trim(), path, entry.line)
        }
      }
      db.exec('COMMIT')
      const results = db.prepare(`
        SELECT path, substr(heading, 1, 160) AS heading, line,
          substr(snippet(sections, -1, '', '', '…', 24), 1, 300) AS snippet
        FROM sections WHERE sections MATCH ?
        ORDER BY bm25(sections, 4, 1), path, line LIMIT ?
      `).all(query, limit + 1)
      return { results: results.slice(0, limit), truncated: results.length > limit }
    } finally {
      db.close()
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}
