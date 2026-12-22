// What outside AI tools put in front of the user through the MCP server: tasks waiting for a click and
// results of finished work.

/** Block ids of time logged by outside tools start with this; Sync leaves them out of the calendar. */
export const LOGGED_PREFIX = 'mcp:'

/** A task an outside tool proposed. Nothing reaches the todo file until the user accepts it. */
export interface Proposal {
  id: string
  /** Vault the proposal was made for. */
  vault: string
  source: string
  /** The task line without its checkbox, tokens included. */
  text: string
  /** Heading the tool suggested ("A › B" or a heading name). */
  heading?: string
  note?: string
  link?: string
  createdAt: string
}

export type ResultStatus = 'new' | 'done' | 'dismissed'

/** A finished piece of work, stored as one Markdown file in the vault. */
export interface ResultItem {
  path: string
  source: string
  title: string
  kind?: string
  /** The source's own id for what this is about, so it isn't posted twice. */
  ref?: string
  status: ResultStatus
  created: string
  files: string[]
  /** Follow-up tasks the tool suggests; each one needs a click. */
  tasks: string[]
  summary: string
}

export interface FeedState {
  proposals: Proposal[]
  /** Results not yet marked done or dismissed, newest first. */
  results: ResultItem[]
}

/** How an outside tool launches the MCP server, and ready-to-copy setup text. */
export interface ConnectInfo {
  command: string
  args: string[]
  claude: { dir: string; command: string; skillInstalled: boolean }[]
  codex: string
  json: string
  skill: string
  /** Prompts for the user's own scheduled tasks outside the app. */
  scheduled: { title: string; when: string; prompt: string }[]
}

// How a proposed heading is compared when it isn't written like any in the task file: case, Markdown marks and punctuation don't count.
const plain = (text: string) => text.normalize('NFC').toLowerCase().replace(/[*`]/g, '').replace(/[^\p{L}\p{M}\p{N}]+/gu, '-').replace(/^-|-$/g, '')

/** The section a proposal goes to unless the user picks another. */
export function defaultSection(sections: string[][], heading?: string): string[] | undefined {
  return (
    (heading?.trim() ? namedSection(sections, heading.trim()) : undefined) ??
    sections.find((s) => s.at(-1)!.toUpperCase() === 'TEMPORARY INBOX') ??
    sections[0]
  )
}

// As written first (full path, then last heading), so a bold heading found earlier never wins over a plain one.
function namedSection(sections: string[][], heading: string): string[] | undefined {
  const literal = heading.toLowerCase()
  const exact = sections.find((s) => s.join(' › ').toLowerCase() === literal) ?? sections.find((s) => s.at(-1)!.toLowerCase() === literal)
  if (exact) return exact
  const want = heading.split('›').map(plain)
  if (!want.every(Boolean)) return undefined
  return sections.find((s) => s.map(plain).join('›') === want.join('›')) ?? (want.length === 1 ? sections.find((s) => plain(s.at(-1)!) === want[0]) : undefined)
}
