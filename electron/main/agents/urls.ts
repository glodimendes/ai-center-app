// Results an agent session posts never carry a live link: a link or image address is how a hostile email would carry private text out.

const REMOVED = '[link removed]'

// Anything with a scheme, "www." addresses, and a bare domain followed by a path.
const URL_RE = /\b(?:[a-z][a-z0-9+.-]{1,15}:\/\/|(?:https?|ftp|file|data|javascript|mailto|tel):)[^\s)>\]"'`]*|\bwww\.[^\s)>\]"'`]+|\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}\/[^\s)>\]"'`]*/gi

export const hasUrl = (s: string) => ((URL_RE.lastIndex = 0), URL_RE.test(s))

export function stripUrls(s: string): string {
  return s.replace(URL_RE, REMOVED)
}

/** Strips the text fields of a post_result or propose_task call. `link` of a proposal is dropped when it holds an address. */
export function stripArgs(raw: unknown): Record<string, unknown> {
  const args = { ...((raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>) }
  for (const key of ['title', 'summary', 'text', 'note', 'heading', 'kind', 'ref']) if (typeof args[key] === 'string') args[key] = stripUrls(args[key] as string)
  for (const key of ['files', 'suggested_tasks']) if (Array.isArray(args[key])) args[key] = (args[key] as unknown[]).map((x) => (typeof x === 'string' ? stripUrls(x) : x))
  if (typeof args.link === 'string' && hasUrl(args.link)) delete args.link
  return args
}
