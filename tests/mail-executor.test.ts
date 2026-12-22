import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import { MailExecutor } from '../electron/main/executor/mail'
import { MailDrafts } from '../electron/main/mail/drafts'
import { SessionStore } from '../electron/main/agents/sessions'
import { SESSION_TOOLS, TOOLS } from '../electron/main/mcp/tools'
import { assistantRole, RED_TEAM_ROLE, ROLES } from '../shared/roles'
import { API_METHODS } from '../shared/api'
import type { MailApproval } from '../shared/mail-drafts'

const draft = { id: 'original', account: 'sender@example.invalid', to: 'reply@example.invalid', subject: 'Re: Review', body: 'Edited reply\nThank you.' }
const dirs: string[] = []
afterEach(() => {
  vi.unstubAllGlobals()
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

function setup() {
  const dir = mkdtempSync(join(tmpdir(), 'mail-review-'))
  dirs.push(dir)
  const drafts = new MailDrafts(join(dir, 'drafts.json'))
  drafts.propose(draft)
  const audit = join(dir, 'mail-audit.jsonl')
  const fetch = vi.fn<typeof globalThis.fetch>()
  vi.stubGlobal('fetch', fetch)
  const executor = new MailExecutor(drafts, audit, () => draft.account, async () => 'fake-token')
  return { executor, drafts, audit, fetch }
}

it('refuses missing and changed approvals without contacting Gmail', async () => {
  const { executor, fetch } = setup()
  await expect(executor.execute(draft as MailApproval)).rejects.toThrow('missing or changed')
  const shown = executor.review(draft.id, 'send', draft)
  for (const changed of [{ body: 'Another body' }, { subject: 'Another subject' }, { to: 'other@example.invalid' }, { action: 'save' }, { ticket: 'other' }]) {
    await expect(executor.execute({ ...shown, ...changed } as MailApproval)).rejects.toThrow('missing or changed')
  }
  expect(fetch).not.toHaveBeenCalled()
})

it.each(['send', 'save'] as const)('uses the approved text for %s and will not replay the action', async (action) => {
  const { executor, drafts, audit, fetch } = setup()
  fetch.mockResolvedValueOnce(Response.json({
    threadId: 'thread', payload: { headers: [{ name: 'Message-ID', value: '<original@example.invalid>' }, { name: 'Subject', value: 'Review' }] }
  })).mockResolvedValueOnce(Response.json({ id: 'created' }))
  const shown = executor.review(draft.id, action, draft)
  await executor.execute(shown)
  const [url, request] = fetch.mock.calls[1]
  expect(url).toMatch(action === 'send' ? /messages\/send$/ : /\/drafts$/)
  const payload = JSON.parse(String(request?.body))
  const { raw, threadId } = action === 'send' ? payload : payload.message
  expect(threadId).toBe('thread')
  const mime = Buffer.from(raw, 'base64url').toString()
  expect(mime).toContain('To: ' + draft.to)
  expect(mime).toContain('In-Reply-To: <original@example.invalid>')
  expect(mime).toContain(Buffer.from(draft.subject).toString('base64'))
  expect(Buffer.from(mime.split('\r\n\r\n')[1], 'base64').toString()).toBe(draft.body)
  expect(drafts.list()).toEqual([])
  expect(readFileSync(audit, 'utf8')).toContain('"outcome":"confirmed"')
  await expect(executor.execute(shown)).rejects.toThrow('missing or changed')
  expect(fetch).toHaveBeenCalledTimes(2)
})

it('retires a draft when the write outcome is uncertain', async () => {
  const { executor, drafts, audit, fetch } = setup()
  fetch.mockResolvedValueOnce(Response.json({})).mockRejectedValueOnce(new Error('connection dropped'))
  const shown = executor.review(draft.id, 'send', draft)
  await expect(executor.execute(shown)).rejects.toThrow('did not confirm')
  drafts.propose(draft)
  expect(() => executor.review(draft.id, 'send', draft)).toThrow()
  expect(fetch).toHaveBeenCalledTimes(2)
  expect(readFileSync(audit, 'utf8')).toContain('"outcome":"unconfirmed"')
})

it('keeps the executor out of public IPC dispatch, MCP and every role', () => {
  const store = new SessionStore()
  const roles = [...ROLES, RED_TEAM_ROLE, ...(['morning', 'afternoon', 'evening'] as const).map(assistantRole)]
  for (const role of roles) {
    const session = store.create(role, 60_000)
    store.arm(session.token)
    for (const name of ['mail-review', 'mail-confirm', 'send_email', 'create_gmail_draft']) {
      expect(Object.hasOwn(API_METHODS, name)).toBe(false)
      expect([...TOOLS, ...SESSION_TOOLS].some((tool) => tool.name === name)).toBe(false)
      expect(store.authorize(session.token, name).ok).toBe(false)
    }
  }
})

it('cannot execute a ticket issued by a previous executor', async () => {
  const { executor, drafts, audit, fetch } = setup()
  const shown = executor.review(draft.id, 'save', draft)
  const restarted = new MailExecutor(drafts, audit, () => draft.account, async () => 'fake-token')
  await expect(restarted.execute(shown)).rejects.toThrow('missing or changed')
  expect(fetch).not.toHaveBeenCalled()
})

it('keeps edited text after a definite rejection and requires a fresh approval', async () => {
  const { executor, drafts, fetch, audit } = setup()
  const text = { ...draft, body: 'Updated reply' }
  fetch.mockResolvedValueOnce(Response.json({})).mockResolvedValueOnce(new Response(null, { status: 403 }))
  const shown = executor.review(draft.id, 'send', text)
  await expect(executor.execute(shown)).rejects.toThrow('It was not sent')
  expect(drafts.list()).toMatchObject([text])
  expect(drafts.propose(draft)).toBe(false)
  expect(readFileSync(audit, 'utf8')).toContain('"outcome":"rejected"')
  await expect(executor.execute(shown)).rejects.toThrow('missing or changed')
  expect(fetch).toHaveBeenCalledTimes(2)
})

it('validates actions, addresses, subjects and bodies at review', () => {
  const { executor, drafts } = setup()
  expect(drafts.propose(draft)).toBe(false)
  expect(drafts.propose({ ...draft, account: 'other@example.invalid' })).toBe(true)
  expect(() => executor.review(draft.id, 'invalid' as 'send', draft)).toThrow('Unknown mail action')
  expect(() => executor.review(draft.id, 'send', { ...draft, to: 'not an address' })).toThrow('email addresses')
  expect(() => executor.review(draft.id, 'send', { ...draft, subject: 'Header\ninjection' })).toThrow('subject and body')
  expect(() => executor.review(draft.id, 'send', { ...draft, body: ' ' })).toThrow('subject and body')
})

it.each(['{', 'null', '{}', '[null]'])('recovers from malformed draft data %s', (value) => {
  const { audit, drafts } = setup()
  writeFileSync(join(dirname(audit), 'drafts.json'), value)
  expect(drafts.list()).toEqual([])
  expect(drafts.propose(draft)).toBe(true)
  expect(drafts.list()).toMatchObject([draft])
})
