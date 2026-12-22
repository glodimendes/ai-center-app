// The mail broker: read-only by construction. A MailSource can only list and get; no write operation exists anywhere.
// A session sees a bounded batch fixed at its first mail_list, excerpts of limited size, and a capped number of calls.
// No Electron imports.
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

export interface MailMeta {
  id: string
  from: string
  subject: string
  date: string
  snippet: string
}

export interface Mail extends MailMeta {
  to?: string
  /** Plain text, cut to the excerpt limit. */
  body: string
}

export interface MailSource {
  account?: string
  /** Every unread mail it knows (the broker decides how many a session sees). */
  list(): MailMeta[]
  get(id: string): Mail
}

export const MAIL_LIMITS = { batch: 10, snippet: 200, excerpt: 4000, calls: 20 }

/** HTML to plain text: comments, scripts, styles and tags go; entities for the common characters are decoded. */
export function htmlToText(html: string): string {
  return html
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style)\b[\s\S]*?<\/\1\s*>/gi, ' ')
    .replace(/<\/?(p|div|br|li|tr|h[1-6])\b[^>]*>/gi, '\n')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n')
    .trim()
}

const oneLine = (s: string) => s.replace(/\s+/g, ' ').trim()

interface Raw {
  id: string
  from: string
  to?: string
  subject: string
  date: string
  unread?: boolean
  text?: string
  html?: string
}

/** A made-up mailbox: one JSON file per mail in a folder (dev only). */
export class FixtureSource implements MailSource {
  constructor(private dir: string) {}

  static exists(dir: string) {
    return existsSync(dir) && readdirSync(dir).some((f) => f.endsWith('.json'))
  }

  private all(): Raw[] {
    return readdirSync(this.dir)
      .filter((f) => f.endsWith('.json'))
      .sort()
      .flatMap((f) => {
        try {
          const m = JSON.parse(readFileSync(join(this.dir, f), 'utf8')) as Raw
          return typeof m.id === 'string' && typeof m.subject === 'string' && (m.text || m.html) ? [m] : []
        } catch {
          return []
        }
      })
  }

  private text = (m: Raw) => (typeof m.text === 'string' && m.text.trim() ? m.text : htmlToText(m.html ?? ''))

  list(): MailMeta[] {
    return this.all()
      .filter((m) => m.unread !== false)
      .map((m) => ({ id: m.id, from: String(m.from ?? ''), subject: m.subject, date: String(m.date ?? ''), snippet: oneLine(this.text(m)).slice(0, MAIL_LIMITS.snippet) }))
  }

  get(id: string): Mail {
    const m = this.all().find((x) => x.id === id)
    if (!m) throw new Error('No such mail.')
    return { id: m.id, from: String(m.from ?? ''), to: m.to, subject: m.subject, date: String(m.date ?? ''), snippet: '', body: this.text(m) }
  }
}

const cap = (v: unknown, n: number) => String(v ?? '').slice(0, n)
/** Header fields are bounded here, whatever the source returns. */
const bound = <T extends MailMeta>(m: T): T => ({ ...m, id: cap(m.id, 200), from: cap(m.from, 200), subject: cap(m.subject, 300), date: cap(m.date, 40) })

/** A call the broker won't serve: the run's call log says so. */
export class MailRefused extends Error {}

/** What one run may see of a mailbox. The batch is a snapshot: what the run sees later is what was in the mailbox at its mail_list. */
export class SessionMail {
  private batch: MailMeta[] | null = null
  private mails = new Map<string, Mail>()
  private calls = 0

  constructor(
    private source: MailSource,
    private limits = MAIL_LIMITS
  ) {}

  get account() {
    return this.source.account
  }

  private count() {
    if (++this.calls > this.limits.calls) throw new MailRefused(`Mail call limit reached (${this.limits.calls} per run).`)
  }

  private snapshot(): MailMeta[] {
    const list = [...this.source.list()]
      .map(bound)
      .sort((a, b) => (Date.parse(b.date) || 0) - (Date.parse(a.date) || 0))
      .slice(0, this.limits.batch)
      .map((m) => ({ ...m, snippet: cap(m.snippet, this.limits.snippet) }))
    // Bodies are read and cut now, so a replaced or reused id in the mailbox can't show anything else later.
    const kept: MailMeta[] = []
    for (const m of list) {
      try {
        const mail = bound(this.source.get(m.id))
        const cut = mail.body.length > this.limits.excerpt
        this.mails.set(m.id, { ...mail, id: m.id, to: mail.to === undefined ? undefined : cap(mail.to, 200), body: cut ? `${mail.body.slice(0, this.limits.excerpt - 6)}\n[cut]` : mail.body })
        kept.push(m)
      } catch {
        /* a mail that can't be read is left out of the batch */
      }
    }
    return kept
  }

  /** The newest unread mails, at most one batch; the same batch on every call of the run. */
  list(): MailMeta[] {
    this.count()
    this.batch ??= this.snapshot()
    return this.batch
  }

  /** Only a mail of this run's batch, as it was at mail_list: plain text cut to the excerpt limit. */
  get(id: string): Mail {
    this.count()
    const mail = this.mails.get(id)
    if (!this.batch?.some((m) => m.id === id) || !mail) throw new MailRefused("That id isn't in this run's batch. Call mail_list first and use its ids.")
    return mail
  }
}
