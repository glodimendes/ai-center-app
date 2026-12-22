import { appendFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import type { MailAction, MailApproval, MailDraft, MailText } from '@shared/mail-drafts'
import type { MailDrafts } from '../mail/drafts'

import { Approval } from './approvals'

export class MailExecutor {
  private approval?: { payload: MailApproval; grant: Approval }

  constructor(
    private drafts: MailDrafts,
    private auditFile: string,
    private account: () => string | undefined,
    private token: () => Promise<string>,
    private endpoint = 'https://gmail.googleapis.com/gmail/v1'
  ) {}

  review(id: string, action: MailAction, text: MailText): MailApproval {
    const draft = this.drafts.list().find((entry) => entry.id === id && entry.account === this.account())
    if (!draft) throw new Error('This draft does not belong to the connected mailbox.')
    if (action !== 'send' && action !== 'save') throw new Error('Unknown mail action.')
    const { to, subject, body } = text
    if (typeof to !== 'string' || to.length > 500 || !to.split(',').every((address) => /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(address.trim()))) {
      throw new Error('Enter email addresses separated by commas.')
    }
    if (typeof subject !== 'string' || subject.length > 500 || /[\x00-\x1f\x7f]/.test(subject) ||
        typeof body !== 'string' || !body.trim() || body.length > 20_000) throw new Error('Check the subject and body.')
    const payload = { id, account: draft.account, action, to, subject, body, ticket: randomUUID() }
    this.approval = { payload, grant: new Approval(payload) }
    return { ...payload }
  }

  invalidate() {
    this.approval = undefined
  }

  async execute(shown: MailApproval) {
    const review = this.approval
    if (!review || !shown || !review.grant.consume(shown)) {
      throw new Error('The approved mail payload is missing or changed. Review the draft again.')
    }
    this.approval = undefined
    const approved = review.payload
    if (approved.account !== this.account()) throw new Error('The connected mailbox changed.')
    const token = await this.token()
    const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }
    const options = { headers, redirect: 'error' as const }
    const query = 'format=metadata&metadataHeaders=Message-ID&metadataHeaders=Subject'
    const original = await fetch(`${this.endpoint}/users/me/messages/${encodeURIComponent(approved.id)}?${query}`, {
      ...options, signal: AbortSignal.timeout(10_000)
    })
    if (!original.ok) throw new Error('Gmail could not load the original message.')
    const parent = await original.json() as {
      threadId?: string
      payload?: { headers?: { name: string; value: string }[] }
    }
    const header = (name: string) => parent.payload?.headers?.find((field) => field.name.toLowerCase() === name)?.value
    const messageId = header('message-id')?.trim()
    const subject = header('subject') ?? ''
    const replyId = messageId && /^<[^<>\s]+@[^<>\s]+>$/.test(messageId) ? messageId : undefined
    const sameSubject = (value: string) => value.replace(/^re:\s*/i, '')
    const threadId = replyId && sameSubject(approved.subject) === sameSubject(subject) ? parent.threadId : undefined
    const message = { raw: encodeMail(approved, replyId), threadId }
    if (approved.account !== this.account()) throw new Error('The connected mailbox changed.')
    this.drafts.consume(approved)
    const { ticket, action } = approved
    const audit = (outcome: string) => appendFileSync(this.auditFile, JSON.stringify({ at: new Date().toISOString(), ticket, action, outcome }) + '\n', { mode: 0o600 })
    audit('attempted')
    let response: Response
    try {
      response = await fetch(this.endpoint + (action === 'send' ? '/users/me/messages/send' : '/users/me/drafts'), {
        ...options,
        method: 'POST',
        body: JSON.stringify(action === 'send' ? message : { message }),
        signal: AbortSignal.timeout(20_000)
      })
    } catch {
      audit('unconfirmed')
      throw new Error('Gmail did not confirm the action. Check Gmail for the result.')
    }
    if (!response.ok) {
      if (response.status >= 400 && response.status < 500 && response.status !== 408) {
        this.drafts.restoreRejected(approved)
        audit('rejected')
        throw new Error(action === 'send' ? 'Gmail rejected the reply. It was not sent.' : 'Gmail rejected the draft. It was not saved to Gmail.')
      }
      audit('unconfirmed')
      throw new Error('Gmail did not confirm the action. Check Gmail for the result.')
    }
    audit('confirmed')
  }
}

function encodeMail({ to, subject, body }: MailDraft, replyId?: string) {
  // Fold encoded words below the RFC 2047 limit without splitting a UTF-8 character.
  const words: string[] = []
  let chunk = ''
  const word = (part: string) => `=?UTF-8?B?${Buffer.from(part).toString('base64')}?=`
  for (const character of subject) {
    if (Buffer.byteLength(chunk + character) > 42) {
      words.push(word(chunk))
      chunk = ''
    }
    chunk += character
  }
  if (chunk) words.push(word(chunk))
  const encodedBody = Buffer.from(body).toString('base64').match(/.{1,76}/g)?.join('\r\n')
  return Buffer.from([
    `To: ${to}`, `Subject: ${words.join('\r\n ')}`,
    ...(replyId ? [`In-Reply-To: ${replyId}`, `References: ${replyId}`] : []), 'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64', '', encodedBody
  ].join('\r\n')).toString('base64url')
}
