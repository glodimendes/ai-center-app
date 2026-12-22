import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import type { MailDraft } from '@shared/mail-drafts'

interface Entry extends MailDraft {
  attempted?: boolean
}

export class MailDrafts {
  constructor(private file: string) {}

  private read(): Entry[] {
    try {
      const value: unknown = existsSync(this.file) ? JSON.parse(readFileSync(this.file, 'utf8')) : []
      return Array.isArray(value) ? value.filter((entry) => entry &&
        ['id', 'account', 'to', 'subject', 'body'].every((key) => typeof entry[key] === 'string')) : []
    } catch (err) {
      if (err instanceof SyntaxError || (err as NodeJS.ErrnoException).code === 'ENOENT') return []
      throw err
    }
  }

  private write(entries: Entry[]) {
    writeFileSync(this.file + '.tmp', JSON.stringify(entries), { mode: 0o600 })
    renameSync(this.file + '.tmp', this.file)
  }

  list(): MailDraft[] {
    return this.read().filter((entry) => !entry.attempted)
  }

  /** False when this mail already has a draft (pending, sent, saved or discarded): one draft per mail, never a silent second one. */
  propose(draft: MailDraft): boolean {
    const entries = this.read()
    if (entries.some(({ id, account }) => id === draft.id && account === draft.account)) return false
    this.write([...entries, { ...draft, createdAt: new Date().toISOString() }])
    return true
  }

  restoreRejected(draft: MailDraft) {
    const entries = this.read()
    const entry = entries.find(({ id, account }) => id === draft.id && account === draft.account)
    if (!entry?.attempted) return
    const { to, subject, body } = draft
    Object.assign(entry, { to, subject, body, attempted: false })
    this.write(entries)
  }

  consume(draft: MailDraft) {
    const entries = this.read()
    const entry = entries.find(({ id, account }) => id === draft.id && account === draft.account)
    if (!entry || entry.attempted) throw new Error('This draft is no longer available.')
    entry.attempted = true
    this.write(entries)
  }
}
