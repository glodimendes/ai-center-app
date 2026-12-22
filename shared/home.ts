// The optional vault file controls Now / Next visibility and the contents of Focus and Updates.

export type HomeSection =
  | { kind: 'now' }
  | { kind: 'triage' }
  /** A section of the day's brief whose heading contains `match`. */
  | { kind: 'brief'; match: string; title?: string }
  /** The results one outside source posted, grouped in Updates. */
  | { kind: 'source'; source: string; title?: string }

export const DEFAULT_HOME: HomeSection[] = [{ kind: 'now' }, { kind: 'triage' }, { kind: 'brief', match: 'priorit' }, { kind: 'brief', match: 'email' }, { kind: 'brief', match: 'temporary inbox' }]

export const HOME_LAYOUT_TEXT = `# Home layout

Home shows Now / Next, Today, Needs your review, and Updates in a fixed order. Remove \`now\` to hide Now / Next. Decisions always appear in Needs your review. The priorities heading feeds Focus. Other brief and source lines set the order of rows in Updates. Text after \`|\` supplies a title.

- now
- triage
- brief: Priorities
- brief: Email
- brief: Temporary Inbox

Other lines you can add:

    - brief: Calendar | Today
    - source: email-triage | Email to answer

\`brief:\` shows the section of today's brief whose heading contains those words. \`source:\` places the results from an outside tool (its \`source\` name) in Updates. Temporary Inbox suggestions always appear in Needs your review.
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

/** Pending suggestions are independent of the Updates layout. Duplicate brief bullets are one decision. */
export function briefSuggestions(sections: { title: string; body: string }[]): string[] {
  const suggestions = sections.filter(({ title }) => /temporary inbox/i.test(title)).flatMap(({ body }) =>
    body.split('\n').flatMap((line) => {
      const text = line.match(/^\s*[-*]\s+(?:\[ \]\s*)?(.+)$/)?.[1]?.trim()
      return text && !/^(?:none\.?$|\[[xX]\])/i.test(text.replace(/\*\*/g, '')) ? [text] : []
    })
  )
  return [...new Set(suggestions)]
}

/** Match a brief's bullet or Markdown link to the visible task title. */
export function focusKey(text: string): string {
  return text
    .replace(/^\s*(?:\d+[.)]|[-*])\s+/, '')
    .replace(/^\s*\[[ xX]\]\s*/, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, path, label) => label ?? path)
    .replace(/[*_`]/g, '')
    .trim().toLowerCase()
}
