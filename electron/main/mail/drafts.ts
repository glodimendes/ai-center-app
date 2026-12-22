import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import type { MailDraft } from '@shared/mail-drafts'

interface Entry extends MailDraft {
  attempted?: boolean
}

export class MailDrafts {
  constructor(private file: string) {}

  private read(): Entry[] {
    return existsSync(this.file) ? JSON.parse(readFileSync(this.file, 'utf8')) : []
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

  consume(draft: MailDraft) {
    const entries = this.read()
    const entry = entries.find(({ id, account }) => id === draft.id && account === draft.account)
    if (!entry || entry.attempted) throw new Error('This draft is no longer available.')
    entry.attempted = true
    this.write(entries)
  }
}
