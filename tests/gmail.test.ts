import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { google } from 'googleapis'
import { AgentHub } from '../electron/main/agents/hub'
import { SessionMail } from '../electron/main/mail/broker'
import { CALLBACK_PATH, GMAIL_SCOPES, GmailAuth, gmailGate, parseCallback } from '../electron/main/mail/gmail-auth'
import { GMAIL_BODY_CAP, GMAIL_TOOLS, GmailMcpClient, minimise, prefetchGmail } from '../electron/main/mail/gmail-mcp'
import { getRole, mcpToolName } from '../shared/roles'

const cleanup: (() => void)[] = []
afterEach(() => cleanup.splice(0).forEach((f) => f()))

/** A fake Gmail MCP server on localhost. It offers write tools too, and records every tools/call. */
async function fakeServer(opts: { threads?: number; sse?: boolean; sentReply?: boolean; hang?: boolean; huge?: boolean; chunked?: boolean } = {}) {
  const calls: { tool: string; args: any }[] = []
  const headers: Record<string, string | string[] | undefined>[] = []
  const n = opts.threads ?? 3
  const mail = (i: number) => ({ id: `m${i}`, subject: `Subject ${i}`, sender: `s${i}@example.test`, date: '2026-12-17T08:00:00Z', snippet: `snip ${i}`, plaintextBody: i === 1 ? 'x'.repeat(5000) : `Body ${i} see https://example.invalid/${i}`, attachments: [{ id: 'a', filename: 'secret.pdf', mimeType: 'application/pdf' }], attachmentIds: ['a'], labelIds: ['INBOX', 'UNREAD'], bcc: 'hidden@example.test' })
  const server: Server = createServer((req, res) => {
    let body = ''
    req.on('data', (c) => (body += c))
    req.on('end', () => {
      headers.push(req.headers)
      const msg = JSON.parse(body)
      if (msg.method === 'notifications/initialized') return void res.writeHead(202).end()
      if (opts.hang && msg.method !== 'notifications/initialized') return
      const reply = (result: unknown) => {
        const payload = JSON.stringify({ jsonrpc: '2.0', id: msg.id, result })
        if (opts.sse) res.writeHead(200, { 'content-type': 'text/event-stream', 'mcp-session-id': 'sess1' }).end(`event: message\ndata: ${payload}\n\n`)
        else res.writeHead(200, { 'content-type': 'application/json', 'mcp-session-id': 'sess1' }).end(payload)
      }
      if (opts.chunked && msg.method === 'initialize') {
        res.writeHead(200, { 'content-type': 'application/json' }) // no Content-Length: sent in pieces
        const piece = 'é'.repeat(1000)
        const timer = setInterval(() => (res.writableEnded || res.destroyed ? clearInterval(timer) : res.write(piece)), 1)
        res.on('close', () => clearInterval(timer))
        return
      }
      if (opts.huge && msg.method === 'initialize') return void res.writeHead(200, { 'content-type': 'application/json' }).end('x'.repeat(50000))
      if (msg.method === 'initialize') return reply({ protocolVersion: '2025-06-18', capabilities: {}, serverInfo: { name: 'fake', version: '1' } })
      const { name, arguments: args } = msg.params
      calls.push({ tool: name, args })
      if (name === 'search_threads') return reply({ structuredContent: { threads: Array.from({ length: n }, (_, i) => ({ id: `t${i + 1}`, messages: [{ id: `m${i + 1}`, labelIds: ['INBOX', 'UNREAD'] }, ...(opts.sentReply ? [{ id: `s${i + 1}`, labelIds: ['SENT'] }] : [])] })) } })
      if (name === 'get_message') return reply({ content: [{ type: 'text', text: JSON.stringify(String(args.messageId).startsWith('s') ? { ...mail(9), id: args.messageId, labelIds: ['SENT'] } : mail(Number(String(args.messageId).slice(1)))) }] })
      reply({ content: [{ type: 'text', text: '{}' }] })
    })
  })
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
  cleanup.push(() => server.close())
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/mcp/v1`
  return { url, calls, headers, client: new GmailMcpClient(async () => 'tok', url, fetch, 300, 20000) }
}

describe('Gmail MCP client', () => {
  it('only the three read tools exist: a direct call to a write tool is refused and never reaches the server', async () => {
    const { client, calls } = await fakeServer()
    expect(GMAIL_TOOLS).toEqual(['search_threads', 'get_message', 'get_thread'])
    await expect(client.call('send_message', { to: 'x' })).rejects.toThrow('Refused')
    await expect(client.call('trash_message', { messageId: 'm1' })).rejects.toThrow('Refused')
    expect(calls).toHaveLength(0)
  })

  it('a prefetch calls only search_threads and get_message, with the bearer token, session header and a batch cap', async () => {
    const { client, calls, headers } = await fakeServer({ threads: 15 })
    const source = await prefetchGmail(client)
    expect(new Set(calls.map((c) => c.tool))).toEqual(new Set(['search_threads', 'get_message']))
    expect(calls[0].args).toMatchObject({ query: 'is:unread in:inbox', pageSize: 10 })
    expect(calls.filter((c) => c.tool === 'get_message')).toHaveLength(10)
    expect(headers.every((h) => h.authorization === 'Bearer tok')).toBe(true)
    expect(headers.at(-1)?.['mcp-session-id']).toBe('sess1')
    expect(source.list()).toHaveLength(10)
  })

  it('returns an empty broker batch without fetching any message for an empty inbox', async () => {
    const { client, calls } = await fakeServer({ threads: 0 })
    expect(new SessionMail(await prefetchGmail(client)).list()).toEqual([])
    expect(calls.map((c) => c.tool)).toEqual(['search_threads'])
  })

  it('understands an event-stream reply', async () => {
    const { client } = await fakeServer({ sse: true, threads: 1 })
    expect((await prefetchGmail(client)).list()).toHaveLength(1)
  })

  it('keeps only sender, subject, date and a body cut to 2,000 characters; attachments and other fields are dropped', async () => {
    const { client } = await fakeServer({ threads: 2 })
    const source = await prefetchGmail(client)
    const m = source.get('m1')
    expect(m.body.length).toBe(GMAIL_BODY_CAP)
    expect(Object.keys(m).sort()).toEqual(['body', 'date', 'from', 'id', 'snippet', 'subject'])
    expect(JSON.stringify([source.list(), m, source.get('m2')])).not.toMatch(/secret\.pdf|hidden@/)
    expect(minimise({ id: 'h', htmlBody: '<p>Hi <b>there</b></p>' }).body).toBe('Hi there')
  })

  it('flows through the unchanged broker: a batch of at most 10, ids outside it refused', async () => {
    const { client } = await fakeServer({ threads: 15 })
    const mail = new SessionMail(await prefetchGmail(client))
    expect(mail.list()).toHaveLength(10)
    expect(() => mail.get('m11')).toThrow(/batch/)
    expect(mail.get('m2').body).toContain('Body 2')
  })
})

describe('Gmail sign-in and gate', () => {
  const auth = (dir: string, enc = true) => new GmailAuth({ tokenFile: join(dir, 'gmail-tokens.bin'), encryptionAvailable: () => enc, encrypt: (s) => Buffer.from(s), decrypt: (b) => b.toString(), openUrl: () => {} }, 'client-id.example', 'secret')
  const tmp = () => {
    const d = mkdtempSync(join(tmpdir(), 'gmail-'))
    cleanup.push(() => rmSync(d, { recursive: true, force: true }))
    return d
  }

  it('requests the four MVP permissions together, with offline access', () => {
    const url = new URL(auth(tmp()).authUrl(new google.auth.OAuth2('c', 's', 'http://127.0.0.1/x'), 'st', 'chal'))
    expect(url.searchParams.get('scope')?.split(' ')).toEqual([
      'https://www.googleapis.com/auth/gmail.readonly',
      'https://www.googleapis.com/auth/gmail.compose',
      'https://www.googleapis.com/auth/calendar.events',
      'https://www.googleapis.com/auth/calendar.calendarlist.readonly'
    ])
    expect(GMAIL_SCOPES).toHaveLength(4)
    expect(url.searchParams.get('access_type')).toBe('offline')
    expect(url.searchParams.get('state')).toBe('st')
    expect(url.searchParams.get('code_challenge')).toBe('chal')
    expect(url.searchParams.get('code_challenge_method')).toBe('S256')
  })

  it('asks existing Gmail connections without Calendar List permission to reconnect', async () => {
    const dir = tmp()
    writeFileSync(join(dir, 'gmail-tokens.bin'), JSON.stringify({ refresh_token: 'fixture', scope: GMAIL_SCOPES.slice(0, -1).join(' ') }))
    const a = auth(dir)
    expect(a.connected).toBe(false)
    await expect(a.accessToken()).rejects.toThrow('Reconnect Google')
  })

  it('disconnect deletes the token file (no token inside, so no call to Google)', async () => {
    const dir = tmp()
    writeFileSync(join(dir, 'gmail-tokens.bin'), JSON.stringify({ scope: 'x' }))
    const a = auth(dir)
    expect(a.connected).toBe(false)
    await a.disconnect()
    expect(existsSync(join(dir, 'gmail-tokens.bin'))).toBe(false)
    expect(a.connected).toBe(false)
  })

  it('does not restore credentials after another sign-in during refresh', async () => {
    const dir = tmp()
    const file = join(dir, 'gmail-tokens.bin')
    const scope = GMAIL_SCOPES.join(' ')
    writeFileSync(file, JSON.stringify({ refresh_token: 'old', access_token: 'old-access', scope }))
    const replacement = JSON.stringify({ refresh_token: 'new', access_token: 'new-access', scope })
    const refresh = vi.spyOn(google.auth.OAuth2.prototype, 'getAccessToken').mockImplementation(async () => {
      writeFileSync(file, replacement)
      return { token: 'refreshed' }
    })
    cleanup.push(() => refresh.mockRestore())
    await expect(auth(dir).accessToken()).rejects.toThrow('sign-in changed')
    expect(readFileSync(file, 'utf8')).toBe(replacement)
  })

  it('rejects an incomplete scope grant before saving a connection', async () => {
    const file = join(tmp(), 'gmail-tokens.bin')
    const exchange = vi.spyOn(google.auth.OAuth2.prototype, 'getToken').mockResolvedValue({
      tokens: { refresh_token: 'fixture', scope: GMAIL_SCOPES.slice(0, -1).join(' ') }
    } as never)
    cleanup.push(() => exchange.mockRestore())
    const a = new GmailAuth({
      tokenFile: file, encryptionAvailable: () => true, encrypt: (value) => Buffer.from(value), decrypt: (value) => value.toString(),
      openUrl: (url) => {
        const params = new URL(url).searchParams
        const callback = new URL(params.get('redirect_uri')!)
        callback.searchParams.set('state', params.get('state')!)
        callback.searchParams.set('code', 'fixture')
        void fetch(callback).then((response) => response.text())
      }
    }, 'client-id.example', 'secret')
    await expect(a.connect()).rejects.toThrow('all required permissions')
    expect(exchange).toHaveBeenCalledOnce()
    expect(existsSync(file)).toBe(false)
  })

  it('records a safe reconnect message on a scheduled run when token refresh fails', async () => {
    const dir = tmp()
    writeFileSync(join(dir, 'gmail-tokens.bin'), JSON.stringify({ refresh_token: 'private-token', email: 'mailbox@example.test', scope: GMAIL_SCOPES.join(' ') }))
    const a = auth(dir)
    expect(a.account).toBe('mailbox@example.test')
    const { url, headers } = await fakeServer()
    const refresh = vi.spyOn(google.auth.OAuth2.prototype, 'getAccessToken').mockRejectedValue(new Error('invalid_grant: private-token'))
    cleanup.push(() => refresh.mockRestore())
    const launch = vi.fn()
    const h = new AgentHub({
      dataDir: dir, binary: 'x', script: 'y', feed: async () => 'ok', changed: () => {},
      signedIn: () => true, launch,
      mailSource: () => prefetchGmail(new GmailMcpClient(() => a.accessToken(), url))
    })
    h.start('assistant', { slot: 'afternoon', scope: 'test' })
    await vi.waitFor(() => expect(h.recent()[0]).toMatchObject({
      gmail: true, status: 'skipped', note: 'Gmail sign-in could not be refreshed. Connect Gmail again in Settings → Mail.'
    }))
    expect(JSON.stringify(h.recent()[0])).not.toContain('private-token')
    expect(headers).toHaveLength(0)
    expect(launch).not.toHaveBeenCalled()
  })

  it('the gate names what is missing', () => {
    expect(gmailGate({ connected: true, trainingOff: true })).toBeNull()
    expect(gmailGate({ connected: false, trainingOff: true })).toMatch(/connect Gmail/)
    expect(gmailGate({ connected: true })).toMatch(/model training/)
    expect(gmailGate({ connected: false })).toMatch(/connect Gmail and tick/)
  })

  it('a mail run on the Gmail source refuses to start until the gate is open, and a failed prefetch releases nothing', async () => {
    let gate: string | null = 'Gmail source not ready: connect Gmail (Settings → Mail).'
    const h = new AgentHub({ dataDir: tmp(), binary: 'x', script: 'y', feed: async () => 'ok', changed: () => {}, signedIn: () => true, mailGate: () => gate, mailSource: () => Promise.reject(new Error('Gmail is not connected.')), claudeBinary: async () => { throw new Error('the CLI must not start') } })
    expect(() => h.start(getRole('mail-triage')!.id)).toThrow(/Gmail source not ready/)
    expect(h.recent()).toHaveLength(0)
    const gatedId = h.start('assistant', { slot: 'afternoon', scope: 'test' })
    expect(h.recent().find((r) => r.id === gatedId)).toMatchObject({ status: 'skipped', gmail: true, note: gate })
    gate = null
    const id = h.start('assistant', { slot: 'afternoon', scope: 'test' })
    for (let i = 0; i < 100 && ['starting', 'running'].includes(h.recent().find((r) => r.id === id)!.status); i++) await new Promise((r) => setTimeout(r, 20))
    const run = h.recent().find((r) => r.id === id)!
    expect(run).toMatchObject({ status: 'skipped', gmail: true, note: expect.stringContaining('reconnect Gmail') })
  })
})

describe('Gmail hardening', () => {
  it('only unread inbox messages enter the snapshot: a sent reply in the same thread is left out', async () => {
    const { client, calls } = await fakeServer({ threads: 2, sentReply: true })
    const source = await prefetchGmail(client)
    expect(source.list().map((m) => m.id)).toEqual(['m1', 'm2'])
    expect(calls.filter((c) => c.tool === 'get_message').map((c) => c.args.messageId)).toEqual(['m1', 'm2'])
  })

  it('a fetched message without UNREAD and INBOX labels is dropped, whatever the search said', async () => {
    const calls: string[] = []
    const client = { call: async (tool: string, args: any) => (calls.push(tool), tool === 'search_threads' ? { threads: [{ id: 't', messages: [{ id: 'a' }, { id: 'b' }] }] } : args.messageId === 'a' ? { id: 'a', labelIds: ['INBOX'], plaintextBody: 'read' } : { id: 'b', labelIds: ['INBOX', 'UNREAD'], plaintextBody: 'new' }) }
    expect((await prefetchGmail(client)).list().map((m) => m.id)).toEqual(['b'])
  })

  it('the callback needs the exact path and state; anything else is ignored', () => {
    expect(parseCallback(`${CALLBACK_PATH}?code=c1&state=s1`, 's1')).toEqual({ code: 'c1' })
    expect(parseCallback(`${CALLBACK_PATH}?code=c1&state=other`, 's1')).toBeNull()
    expect(parseCallback(`${CALLBACK_PATH}?code=c1`, 's1')).toBeNull()
    expect(parseCallback('/?code=c1&state=s1', 's1')).toBeNull()
    expect(parseCallback(`${CALLBACK_PATH}?error=access_denied&state=s1`, 's1')).toEqual({ error: 'access_denied' })
  })

  it('without system encryption nothing is saved or read, and connecting refuses', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'gmail-'))
    cleanup.push(() => rmSync(dir, { recursive: true, force: true }))
    const file = join(dir, 'gmail-tokens.bin')
    const a = new GmailAuth({ tokenFile: file, encryptionAvailable: () => false, encrypt: (s) => Buffer.from(s), decrypt: (b) => b.toString(), openUrl: () => {} }, 'id')
    await expect(a.connect()).rejects.toThrow(/cannot encrypt/)
    writeFileSync(file, JSON.stringify({ refresh_token: 'plain' }))
    expect(a.connected).toBe(false)
    await expect(a.accessToken()).rejects.toThrow(/Reconnect Google/)
  })

  it('a server that never answers, or answers too much, fails the prefetch', async () => {
    const hang = await fakeServer({ hang: true })
    await expect(prefetchGmail(hang.client)).rejects.toThrow()
    const huge = await fakeServer({ huge: true })
    await expect(prefetchGmail(huge.client)).rejects.toThrow(/too large/)
    const chunked = await fakeServer({ chunked: true })
    await expect(prefetchGmail(chunked.client)).rejects.toThrow(/too large/)
    const slow = { call: () => new Promise<never>(() => {}) }
    await expect(prefetchGmail(slow, { timeoutMs: 50 })).rejects.toThrow(/too long/)
  })

  it('a link inside a Gmail mail never reaches a posted result', async () => {
    const { client } = await fakeServer({ threads: 2 })
    const dir = mkdtempSync(join(tmpdir(), 'gmail-'))
    cleanup.push(() => rmSync(dir, { recursive: true, force: true }))
    const fed: any[] = []
    const h: AgentHub = new AgentHub({
      dataDir: dir, binary: 'x', script: 'y', changed: () => {}, signedIn: () => true, claudeBinary: async () => 'x', assistantScope: () => 'test',
      feed: async (tool, args) => (fed.push({ tool, args }), 'ok'),
      mailSource: () => prefetchGmail(client),
      launch: (spec) => {
        const cfg = JSON.parse(readFileSync(spec.args[spec.args.indexOf('--mcp-config') + 1], 'utf8'))
        const token = cfg.mcpServers['ai-center'].args.find((a: string) => a.startsWith('AI_CENTER_SESSION=')).slice('AI_CENTER_SESSION='.length)
        spec.onArmed({ ok: true, tools: spec.role.tools.map(mcpToolName), plugins: [] })
        const done = (async () => {
          await h.dispatch('mail_list', {}, new Date(), token)
          const mail: any = await h.dispatch('mail_get', { id: 'm2' }, new Date(), token)
          expect(mail.body).toContain('https://example.invalid/2')
          await h.dispatch('post_result', { ref: 'm2', title: 'x', summary: `Reply needed, see ${mail.body}` }, new Date(), token)
          await h.dispatch('propose_task', { ref: 'm2', text: 'Reply to the message' }, new Date(), token)
          return { code: 0, text: 'done', isError: false, limits: [], attempts: [] }
        })()
        return { done, cancel: () => {} }
      }
    })
    const id = h.start('assistant', { slot: 'afternoon', scope: 'test' })
    for (let i = 0; i < 100 && ['starting', 'running'].includes(h.recent().find((r) => r.id === id)!.status); i++) await new Promise((r) => setTimeout(r, 20))
    const rec = h.recent().find((r) => r.id === id)!
    expect(rec.reason ?? rec.status).toBe('done')
    expect(fed.map((call) => call.tool)).toEqual(['post_result', 'propose_task'])
    expect(JSON.stringify(fed)).not.toMatch(/example\.invalid/)
  })
})
