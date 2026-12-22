// Gmail through Google's own Gmail MCP server, read-only by construction. App code (never the agent) fetches a snapshot of a few
// unread mails at run start and hands it to the unchanged broker as a MailSource. The server has 23 write tools and no per-tool
// restriction, so the only way out of this file is `call`, and `call` refuses every tool but three. No Electron imports.
import { htmlToText, type Mail, type MailMeta, type MailSource } from './broker'

export const GMAIL_MCP_URL = 'https://gmailmcp.googleapis.com/mcp/v1'
/** The only tools this client will ever call. */
export const GMAIL_TOOLS = ['search_threads', 'get_message', 'get_thread']
/** What a snapshot keeps of a mail's body. */
export const GMAIL_BODY_CAP = 2000
const PROTOCOL = '2025-06-18'
/** One request may take this long, and one reply may be this big. */
export const REQUEST_TIMEOUT_MS = 20_000
export const MAX_REPLY_BYTES = 1_000_000
export const PREFETCH_TIMEOUT_MS = 60_000

type Fetch = typeof fetch

/** A small Streamable HTTP client: initialize, notifications/initialized, tools/call, the session header. JSON or SSE replies. */
export class GmailMcpClient {
  private session: string | null = null
  private ready = false
  private id = 0

  constructor(
    private token: () => Promise<string>,
    private url = GMAIL_MCP_URL,
    private fetchImpl: Fetch = fetch,
    private timeoutMs = REQUEST_TIMEOUT_MS,
    private maxBytes = MAX_REPLY_BYTES
  ) {}

  private async post(body: unknown, expectReply: boolean): Promise<any> {
    const token = await this.token()
    const res = await this.fetchImpl(this.url, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${token}`,
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
        ...(this.ready ? { 'mcp-protocol-version': PROTOCOL } : {}),
        ...(this.session ? { 'mcp-session-id': this.session } : {})
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(this.timeoutMs)
    }).catch(() => {
      throw new Error('Gmail could not be reached. Try again later.')
    })
    const sid = res.headers.get('mcp-session-id')
    if (sid) this.session = sid
    if (!res.ok) throw new Error(`Gmail MCP server answered ${res.status}.`)
    if (!expectReply) return null
    if (Number(res.headers.get('content-length') ?? 0) > this.maxBytes) throw new Error('Gmail MCP reply too large.')
    const text = await this.readCapped(res)
    const wantId = (body as { id: number }).id
    const messages: any[] = (res.headers.get('content-type') ?? '').includes('text/event-stream')
      ? text.split('\n').filter((l) => l.startsWith('data:')).flatMap((l) => { try { return [JSON.parse(l.slice(5))] } catch { return [] } })
      : [JSON.parse(text)]
    const reply = messages.find((m) => m?.id === wantId)
    if (!reply) throw new Error('No reply from the Gmail MCP server.')
    if (reply.error) throw new Error(`Gmail MCP error: ${String(reply.error.message ?? 'unknown').slice(0, 200)}`)
    return reply.result
  }

  /** Reads the body chunk by chunk, counting bytes; over the cap the stream is cancelled and the call fails. */
  private async readCapped(res: Response): Promise<string> {
    if (!res.body) return ''
    const reader = res.body.getReader()
    const chunks: Uint8Array[] = []
    let total = 0
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      total += value.byteLength
      if (total > this.maxBytes) {
        await reader.cancel().catch(() => {})
        throw new Error('Gmail MCP reply too large.')
      }
      chunks.push(value)
    }
    return Buffer.concat(chunks).toString('utf8')
  }

  private async init() {
    if (this.ready) return
    await this.post({ jsonrpc: '2.0', id: ++this.id, method: 'initialize', params: { protocolVersion: PROTOCOL, capabilities: {}, clientInfo: { name: 'ai-center', version: '1' } } }, true)
    this.ready = true
    await this.post({ jsonrpc: '2.0', method: 'notifications/initialized' }, false)
  }

  /** The one way to reach the server. Anything but a read tool is refused before a request exists. */
  async call(tool: string, args: Record<string, unknown>): Promise<any> {
    if (!GMAIL_TOOLS.includes(tool)) throw new Error(`Refused: ${tool} is not a read tool of the Gmail source.`)
    await this.init()
    const result = await this.post({ jsonrpc: '2.0', id: ++this.id, method: 'tools/call', params: { name: tool, arguments: args } }, true)
    if (result?.isError) throw new Error(`Gmail tool ${tool} failed.`)
    if (result?.structuredContent) return result.structuredContent
    const text = (result?.content ?? []).find((c: any) => c?.type === 'text')?.text
    return text ? JSON.parse(text) : {}
  }
}

const str = (v: unknown) => (typeof v === 'string' ? v : '')

/** Sender, subject, date and a plain-text body cut to GMAIL_BODY_CAP: nothing else of a mail is kept (no attachments, no other headers). */
export function minimise(m: any): Mail {
  const body = str(m?.plaintextBody).trim() || htmlToText(str(m?.htmlBody))
  return { id: str(m?.id), from: str(m?.sender), subject: str(m?.subject), date: str(m?.date), snippet: str(m?.snippet), body: body.slice(0, GMAIL_BODY_CAP) }
}

const hasLabels = (m: any, ...need: string[]) => Array.isArray(m?.labelIds) && need.every((l) => m.labelIds.includes(l)) && !m.labelIds.includes('SENT')
/** A mail goes in only if its own labels say unread, in the inbox and not sent: a thread matching the search proves nothing about each message. */
const eligible = (m: any) => hasLabels(m, 'UNREAD', 'INBOX')

/** Unread inbox messages (at most `max`, never a sent one), newest of each thread first. Bounded in time: a slow server fails the run before it starts. */
export function prefetchGmail(client: Pick<GmailMcpClient, 'call'>, opts: { query?: string; max?: number; timeoutMs?: number } = {}): Promise<MailSource> {
  const work = fetchSnapshot(client, opts)
  let timer: NodeJS.Timeout
  const limit = new Promise<never>((_, reject) => (timer = setTimeout(() => reject(new Error('Gmail took too long to answer.')), opts.timeoutMs ?? PREFETCH_TIMEOUT_MS)))
  return Promise.race([work, limit]).finally(() => clearTimeout(timer))
}

async function fetchSnapshot(client: Pick<GmailMcpClient, 'call'>, opts: { query?: string; max?: number }): Promise<MailSource> {
  const max = Math.min(Math.max(opts.max ?? 10, 1), 10)
  const found = await client.call('search_threads', { query: opts.query || 'is:unread in:inbox', pageSize: max, view: 'THREAD_VIEW_MINIMAL' })
  const candidates: string[] = []
  for (const t of Array.isArray(found?.threads) ? found.threads : []) {
    for (const m of (Array.isArray(t?.messages) ? [...t.messages].reverse() : [])) {
      // Search labels, when given, are a first filter; the fetched message is checked again below.
      if (m?.id && (m.labelIds === undefined || eligible(m))) candidates.push(String(m.id))
    }
  }
  const mails = new Map<string, Mail>()
  for (const id of candidates.slice(0, 2 * max)) {
    if (mails.size >= max) break
    const full = await client.call('get_message', { messageId: id, messageFormat: 'PLAIN_TEXT' })
    if (!eligible(full)) continue
    mails.set(id, { ...minimise(full), id })
  }
  return {
    list: (): MailMeta[] => [...mails.values()].map(({ id, from, subject, date, body }) => ({ id, from, subject, date, snippet: body.replace(/\s+/g, ' ').slice(0, 200) })),
    get(id: string) {
      const m = mails.get(id)
      if (!m) throw new Error('No such mail.')
      return m
    }
  }
}
