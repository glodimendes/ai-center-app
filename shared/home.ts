// Home is laid out from an optional vault file: one list line per section, top to bottom.

export type HomeSection =
  | { kind: 'now' }
  | { kind: 'triage' }
  /** A section of the day's brief whose heading contains `match`. */
  | { kind: 'brief'; match: string; title?: string }
  /** The results one outside source posted, in a card of their own instead of in the triage list. */
  | { kind: 'source'; source: string; title?: string }

export const DEFAULT_HOME: HomeSection[] = [{ kind: 'now' }, { kind: 'triage' }, { kind: 'brief', match: 'priorit' }, { kind: 'brief', match: 'email' }, { kind: 'brief', match: 'temporary inbox' }]

export const HOME_LAYOUT_TEXT = `# Home layout

The sections of AI Center's Home, top to bottom: one list line each. Edit, reorder or remove lines; text after \`|\` is the card's title.

- now
- triage
- brief: Priorities
- brief: Email
- brief: Temporary Inbox

Other lines you can add:

    - brief: Calendar | Today
    - source: email-triage | Email to answer

\`brief:\` shows the section of today's brief whose heading contains those words. \`source:\` gives what one outside tool posts (its \`source\` name) a card of its own. The triage list is always shown.
`

/** Same source however it is spelled: "Email Triage" and "email-triage". */
export const sourceKey = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '')

/** Reads the list lines (indented examples and prose are ignored). No usable line: the default layout. */
export function parseHome(text: string | null): HomeSection[] {
  const out: HomeSection[] = []
  for (const line of (text ?? '').split('\n')) {
    const m = line.match(/^[-*]\s+(now|triage|brief|source)\s*(?::\s*([^|]+?))?\s*(?:\|\s*(.+?))?\s*$/i)
    if (!m) continue
    const kind = m[1].toLowerCase() as HomeSection['kind']
    const title = m[3] ? { title: m[3] } : {}
    if (kind === 'now' || kind === 'triage') {
      if (!out.some((s) => s.kind === kind)) out.push({ kind })
    } else if (m[2]) out.push(kind === 'brief' ? { kind, match: m[2].toLowerCase(), ...title } : { kind, source: m[2], ...title })
  }
  if (!out.length) return DEFAULT_HOME
  // Proposed tasks wait for a click: they can't be laid out away.
  return out.some((s) => s.kind === 'triage') ? out : [{ kind: 'triage' }, ...out]
}
