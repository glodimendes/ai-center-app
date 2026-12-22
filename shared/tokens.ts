import type { Priority, Timing } from './types'
import { describeRepeat, parseRepeat } from './repeat'
import { isZone } from './deadline'

// Inline task metadata. Everything is optional so plain checklist lines keep working.
//   ~2h  ~45m  ~1h30m  ~1.5h        estimate
//   due:2026-11-12                  deadline (canonical)
//   by 31/10  by 05.11  by 1/9/2027 deadline (the user's existing style)
//   tz:Europe/Zurich                the zone the deadline ends in (only read next to a deadline)
//   !urgent  !high  !medium  !low   priority
//   @spread  @asap                  timing override (spread evenly until the deadline / as soon as possible)
//   repeat:weekly  repeat:3d  repeat:mon,thu   repeating task (shared/repeat.ts)
//   postpone:2026-11-20             not planned before that date
//   3x/week  2x/w                   habit: that many sessions a week, on different days, any days

const ESTIMATE_RE = /(^|\s)~(\d+(?:\.\d+)?h(?:\d+m)?|\d+m)(?=\s|$)/
const DUE_ISO_RE = /(^|\s)due:(\d{4}-\d{2}-\d{2})(?=\s|$)/
const DUE_BY_RE = /(\s[-–—]\s*|\s)by\s+(\d{1,2})([./])(\d{1,2})(?:\3(\d{2,4}))?(?=[\s,.;)]|$)/i
const ZONE_RE = /(^|\s)tz:([A-Za-z][\w+-]*(?:\/[\w+-]+)*)(?=\s|$)/
const PRIORITY_RE = /(^|\s)!(urgent|high|medium|low)(?=\s|$)/i
const TIMING_RE = /(^|\s)@(spread|asap)(?=\s|$)/i
const REPEAT_RE = /(^|\s)repeat:([a-z0-9,:]+)(?=\s|$)/i
const POSTPONE_RE = /(^|\s)postpone:(\d{4}-\d{2}-\d{2})(?=\s|$)/
const HABIT_RE = /(^|\s)([1-7])x\/(?:week|w)(?=\s|$)/i

export interface ParsedTokens {
  title: string
  estimateMin?: number
  due?: string
  dueStyle?: 'iso' | 'by-slash' | 'by-dot'
  dueZone?: string
  priority?: Priority
  timing?: Timing
  repeat?: string
  postponed?: string
  perWeek?: number
}

export function parseDuration(token: string): number | undefined {
  const m = token.match(/^(\d+(?:\.\d+)?)h(?:(\d+)m)?$|^(\d+)m$/)
  if (!m) return undefined
  if (m[3]) return Number(m[3])
  return Math.round(Number(m[1]) * 60 + (m[2] ? Number(m[2]) : 0))
}

export function formatDuration(min: number): string {
  const h = Math.floor(min / 60)
  const m = Math.round(min % 60)
  if (h && m) return `${h}h${m}m`
  if (h) return `${h}h`
  return `${m}m`
}

const pad = (n: number) => String(n).padStart(2, '0')
export const isoDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

/** Year for a day/month with no year: keep it within roughly ±6 months of today. */
export function inferYear(day: number, month: number, today: Date): number {
  const y = today.getFullYear()
  const candidate = new Date(y, month - 1, day)
  const diffDays = (candidate.getTime() - today.getTime()) / 86_400_000
  if (diffDays > 185) return y - 1
  if (diffDays < -180) return y + 1
  return y
}

export function parseTokens(text: string, today: Date): ParsedTokens {
  let title = text
  const out: ParsedTokens = { title: '' }

  const est = title.match(ESTIMATE_RE)
  if (est) {
    out.estimateMin = parseDuration(est[2])
    title = title.replace(ESTIMATE_RE, '$1')
  }

  const iso = title.match(DUE_ISO_RE)
  if (iso) {
    out.due = iso[2]
    out.dueStyle = 'iso'
    title = title.replace(DUE_ISO_RE, '$1')
  } else {
    const by = title.match(DUE_BY_RE)
    if (by) {
      const day = Number(by[2])
      const month = Number(by[4])
      if (day >= 1 && day <= 31 && month >= 1 && month <= 12) {
        let year = by[5] ? Number(by[5]) : inferYear(day, month, today)
        if (year < 100) year += 2000
        out.due = `${year}-${pad(month)}-${pad(day)}`
        out.dueStyle = by[3] === '.' ? 'by-dot' : 'by-slash'
        title = title.replace(DUE_BY_RE, '')
      }
    }
  }

  const zone = out.due ? title.match(ZONE_RE) : null
  if (zone && isZone(zone[2])) {
    out.dueZone = zone[2]
    title = title.replace(ZONE_RE, '$1')
  }

  const pri = title.match(PRIORITY_RE)
  if (pri) {
    out.priority = pri[2].toLowerCase() as Priority
    title = title.replace(PRIORITY_RE, '$1')
  }

  const tim = title.match(TIMING_RE)
  if (tim) {
    out.timing = tim[2].toLowerCase() as Timing
    title = title.replace(TIMING_RE, '$1')
  }

  const rep = title.match(REPEAT_RE)
  if (rep && parseRepeat(rep[2])) {
    out.repeat = rep[2].toLowerCase()
    title = title.replace(REPEAT_RE, '$1')
  }

  const post = title.match(POSTPONE_RE)
  if (post) {
    out.postponed = post[2]
    title = title.replace(POSTPONE_RE, '$1')
  }

  const habit = title.match(HABIT_RE)
  if (habit) {
    out.perWeek = Number(habit[2])
    title = title.replace(HABIT_RE, '$1')
  }

  out.title = title.replace(/\s{2,}/g, ' ').trim()
  return out
}

function formatDue(due: string, style: ParsedTokens['dueStyle']): string {
  if (style === 'by-slash' || style === 'by-dot') {
    const [, m, d] = due.split('-')
    const sep = style === 'by-dot' ? '.' : '/'
    return `by ${d}${sep}${m}`
  }
  return `due:${due}`
}

export interface TokenEdit {
  title?: string
  estimateMin?: number | null
  due?: string | null
  dueZone?: string | null
  priority?: Priority
  timing?: Timing | null
  repeat?: string | null
  postponed?: string | null
  perWeek?: number | null
}

/**
 * Edit the metadata of a task body in place: existing tokens are replaced where they
 * stand, new tokens are appended, removed tokens are cut. A title change rebuilds the
 * body as `title + tokens`.
 */
export function editTokens(body: string, edit: TokenEdit, today: Date): string {
  const parsed = parseTokens(body, today)
  if (edit.title !== undefined && edit.title.trim() !== parsed.title) {
    const est = edit.estimateMin === undefined ? parsed.estimateMin : edit.estimateMin ?? undefined
    const due = edit.due === undefined ? parsed.due : edit.due ?? undefined
    const pri = edit.priority ?? parsed.priority
    const parts = [edit.title.trim()]
    if (due) parts.push(formatDue(due, parsed.dueStyle))
    const zone = edit.dueZone === undefined ? parsed.dueZone : edit.dueZone ?? undefined
    if (due && zone) parts.push(`tz:${zone}`)
    if (est) parts.push(`~${formatDuration(est)}`)
    if (pri && pri !== 'medium') parts.push(`!${pri}`)
    const tim = edit.timing === undefined ? parsed.timing : edit.timing ?? undefined
    if (tim) parts.push(`@${tim}`)
    const rep = edit.repeat === undefined ? parsed.repeat : edit.repeat ?? undefined
    if (rep) parts.push(`repeat:${rep}`)
    const post = edit.postponed === undefined ? parsed.postponed : edit.postponed ?? undefined
    if (post) parts.push(`postpone:${post}`)
    const per = edit.perWeek === undefined ? parsed.perWeek : edit.perWeek ?? undefined
    if (per) parts.push(`${per}x/week`)
    return parts.join(' ')
  }

  let out = body
  if (edit.estimateMin !== undefined) {
    if (edit.estimateMin === null) out = out.replace(ESTIMATE_RE, '$1')
    else if (ESTIMATE_RE.test(out)) out = out.replace(ESTIMATE_RE, `$1~${formatDuration(edit.estimateMin)}`)
    else out = `${out.trimEnd()} ~${formatDuration(edit.estimateMin)}`
  }
  if (edit.due !== undefined) {
    const style = parsed.dueStyle
    if (DUE_ISO_RE.test(out)) {
      out = edit.due === null ? out.replace(DUE_ISO_RE, '$1') : out.replace(DUE_ISO_RE, `$1due:${edit.due}`)
    } else if (parsed.dueStyle && DUE_BY_RE.test(out)) {
      out = edit.due === null ? out.replace(DUE_BY_RE, '') : out.replace(DUE_BY_RE, (_m, lead) => `${lead}${formatDue(edit.due as string, style)}`)
    } else if (edit.due !== null) {
      out = `${out.trimEnd()} due:${edit.due}`
    }
  }
  // A zone only means something next to a deadline, so it leaves with it.
  if (edit.dueZone !== undefined || edit.due === null) {
    const token = edit.dueZone && edit.due !== null ? `tz:${edit.dueZone}` : ''
    if (ZONE_RE.test(out)) out = out.replace(ZONE_RE, token ? `$1${token}` : '$1')
    else if (token) out = `${out.trimEnd()} ${token}`
  }
  if (edit.priority !== undefined) {
    const token = edit.priority === 'medium' ? '' : `!${edit.priority}`
    if (PRIORITY_RE.test(out)) out = out.replace(PRIORITY_RE, token ? `$1${token}` : '$1')
    else if (token) out = `${out.trimEnd()} ${token}`
  }
  if (edit.timing !== undefined) {
    const token = edit.timing ? `@${edit.timing}` : ''
    if (TIMING_RE.test(out)) out = out.replace(TIMING_RE, token ? `$1${token}` : '$1')
    else if (token) out = `${out.trimEnd()} ${token}`
  }
  if (edit.repeat !== undefined) {
    const token = edit.repeat ? `repeat:${edit.repeat}` : ''
    if (REPEAT_RE.test(out)) out = out.replace(REPEAT_RE, token ? `$1${token}` : '$1')
    else if (token) out = `${out.trimEnd()} ${token}`
  }
  if (edit.postponed !== undefined) {
    const token = edit.postponed ? `postpone:${edit.postponed}` : ''
    if (POSTPONE_RE.test(out)) out = out.replace(POSTPONE_RE, token ? `$1${token}` : '$1')
    else if (token) out = `${out.trimEnd()} ${token}`
  }
  if (edit.perWeek !== undefined) {
    const token = edit.perWeek ? `${edit.perWeek}x/week` : ''
    if (HABIT_RE.test(out)) out = out.replace(HABIT_RE, token ? `$1${token}` : '$1')
    else if (token) out = `${out.trimEnd()} ${token}`
  }
  return out.replace(/[ \t]{2,}/g, ' ').trimEnd()
}

// Metadata as words, for display only: the line in the vault keeps its tokens.

/** "Dec 21", with the year when it isn't this one. */
export function dayWords(iso: string, today: Date): string {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(y === today.getFullYear() ? {} : { year: 'numeric' }) })
}

/** A day with its weekday: "Mon, Dec 21", with the year when it isn't this one. */
export const weekdayWords = (iso: string, today: Date): string => {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', ...(y === today.getFullYear() ? {} : { year: 'numeric' }) })
}

/** A span of days: "Dec 21 – 27", "Nov 30 – Dec 6"; both years when either isn't this one. */
export function rangeWords(from: string, to: string, today: Date): string {
  const [a, b] = [from, to].map((iso) => {
    const [y, m, d] = iso.split('-').map(Number)
    return new Date(y, m - 1, d)
  })
  const year = a.getFullYear() !== today.getFullYear() || b.getFullYear() !== today.getFullYear()
  // Intl puts thin spaces round the dash.
  return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', ...(year ? { year: 'numeric' } : {}) }).formatRange(a, b).replace(/\s+/g, ' ')
}

/** The short day of lists: "Today", "Tomorrow", "Fri" within the week, else "Dec 21". */
export function shortDay(iso: string, today: Date): string {
  const [y, m, d] = iso.split('-').map(Number)
  const day = new Date(y, m - 1, d)
  const diff = Math.round((day.getTime() - new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime()) / 86_400_000)
  if (diff === 0) return 'Today'
  if (diff === 1) return 'Tomorrow'
  if (diff === -1) return 'Yesterday'
  return diff > 1 && diff < 7 ? day.toLocaleDateString('en-US', { weekday: 'short' }) : dayWords(iso, today)
}

export const priorityWords = (p: Priority) => (p === 'urgent' ? 'Urgent' : `${p[0].toUpperCase()}${p.slice(1)} priority`)
export const timingWords = (t: Timing) => (t === 'spread' ? 'Spread until due' : 'As soon as possible')

/** A task line as its title followed by its metadata in words; a line without tokens is returned as written. */
export function taskInWords(text: string, today: Date): string {
  const p = parseTokens(text, today)
  const words = [
    p.due && `Due ${dayWords(p.due, today)}${p.dueZone ? ` (${p.dueZone})` : ''}`,
    p.estimateMin && `~${formatDuration(p.estimateMin)}`,
    p.priority && priorityWords(p.priority),
    p.timing && timingWords(p.timing),
    p.repeat && describeRepeat(p.repeat),
    p.postponed && `Not before ${dayWords(p.postponed, today)}`,
    p.perWeek && `${p.perWeek}× a week`
  ].filter((w): w is string => Boolean(w))
  return words.length ? [p.title, ...words].filter(Boolean).join(' · ') : text
}

const PROSE_RE = /(^|[\s(])(?:(due|postpone):(\d{4}-\d{2}-\d{2})|!(urgent|high|medium|low)|@(spread|asap)|repeat:([a-z0-9,:]*[a-z0-9])|tz:([A-Za-z][\w+-]*(?:\/[\w+-]+)*)|([1-7])x\/(?:week|w))(?=$|[\s,.;:)])/gi

/** Tokens quoted inside free text, replaced where they stand. "by 31/10" is left alone: in prose it is ordinary English. */
export function proseInWords(text: string, today: Date): string {
  return text.replace(PROSE_RE, (match, lead: string, key?: string, date?: string, pri?: string, timing?: string, repeat?: string, zone?: string, perWeek?: string) => {
    if (date) return `${lead}${key!.toLowerCase() === 'due' ? 'Due' : 'Not before'} ${dayWords(date, today)}`
    if (pri) return lead + priorityWords(pri.toLowerCase() as Priority)
    if (timing) return lead + timingWords(timing.toLowerCase() as Timing)
    if (repeat) return parseRepeat(repeat) ? lead + describeRepeat(repeat) : match
    if (perWeek) return `${lead}${perWeek}× a week`
    return zone && isZone(zone) ? `${lead}(${zone})` : match
  })
}

/** ISO dates and the planner's "at 12-04 10:00" in generated messages, as short days. */
export function readableDates(text: string, today: Date): string {
  return text
    .replace(/\b\d{4}-\d{2}-\d{2}\b/g, (iso) => shortDay(iso, today))
    .replace(/\bat (\d{2}-\d{2}) (?=\d{2}:\d{2})/g, (_m, md: string) => `at ${shortDay(`${today.getFullYear()}-${md}`, today)} `)
}
