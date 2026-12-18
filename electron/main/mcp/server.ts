// The stdio MCP server outside tools launch (the app's own binary with ELECTRON_RUN_AS_NODE=1). It holds no
// logic and never touches the vault: it forwards calls to the running app over a local socket, so the app
// stays the only writer. With the app closed, writes are queued in app data and applied at its next start.
// MCP is spoken by hand (newline-delimited JSON-RPC): initialize, tools/list, tools/call.
import { appendFileSync, mkdirSync } from 'node:fs'
import { connect } from 'node:net'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { INBOX_QUEUE, SOCKET } from './wire'
import { MCP_INSTRUCTIONS } from './protocol'
import { SESSION_TOOLS, TOOLS } from './tools'

const DATA = process.env.AI_CENTER_DATA || join(homedir(), 'Library/Application Support/AI Center Planner')

// Set only for an agent run started by the app: every call carries it, and the app checks it against the run's role.
const SESSION = process.env.AI_CENTER_SESSION || undefined

class AppClosed extends Error {}

function ask(tool: string, args: unknown): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const socket = connect(join(DATA, SOCKET))
    let buf = ''
    let connected = false
    socket.setEncoding('utf8')
    socket.setTimeout(120_000, () => socket.destroy(new Error("AI Center didn't answer in time. Check the app before retrying.")))
    socket.on('connect', () => {
      connected = true
      socket.write(`${JSON.stringify({ tool, args, token: SESSION })}\n`)
    })
    socket.on('data', (d) => {
      buf += d
      if (!buf.includes('\n')) return
      socket.end()
      const reply = JSON.parse(buf.slice(0, buf.indexOf('\n'))) as { ok: boolean; result?: unknown; error?: string }
      if (reply.ok) resolve(reply.result)
      else reject(new Error(reply.error))
    })
    socket.on('error', (err) => reject(connected ? err : new AppClosed()))
    socket.on('close', () => reject(new Error('AI Center closed the connection.')))
  })
}

async function callTool(name: string, args: unknown): Promise<unknown> {
  const tool = (SESSION ? [...TOOLS, ...SESSION_TOOLS] : TOOLS).find((t) => t.name === name)
  if (!tool) throw new Error(`Unknown tool ${name}`)
  try {
    return await ask(name, args)
  } catch (err) {
    if (!(err instanceof AppClosed)) throw err
    // A run of the app never queues writes for later: it fails, so nothing is applied after the run ended.
    if (SESSION || !tool.write) throw new Error('AI Center is not open. Ask the user to open it, then try again.')
    mkdirSync(DATA, { recursive: true })
    appendFileSync(join(DATA, INBOX_QUEUE), `${JSON.stringify({ tool: name, args, at: new Date().toISOString() })}\n`, { mode: 0o600 })
    return 'AI Center is not open. Saved; it will be applied the next time the app starts.'
  }
}

type Message = { id?: string | number; method?: string; params?: { name?: string; arguments?: unknown; protocolVersion?: string } }

const send = (msg: object) => process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', ...msg })}\n`)

async function handle({ id, method, params }: Message) {
  // Notifications (no id) need no answer.
  if (id === undefined) return
  if (method === 'initialize')
    return send({ id, result: { protocolVersion: params?.protocolVersion ?? '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'ai-center', version: '1' }, ...(SESSION ? {} : { instructions: MCP_INSTRUCTIONS }) } })
  if (method === 'ping') return send({ id, result: {} })
  if (method === 'tools/list') {
    // With a session token the app says which tools the role has; without one the list is today's, with no mail tools.
    let shown = TOOLS
    if (SESSION) {
      try {
        const names = (await ask('__tools', {})) as string[]
        shown = [...TOOLS, ...SESSION_TOOLS].filter((t) => names.includes(t.name))
      } catch {
        shown = []
      }
    }
    return send({ id, result: { tools: shown.map(({ write, ...t }) => ({ ...t, annotations: { readOnlyHint: !write } })) } })
  }
  if (method === 'tools/call') {
    try {
      const out = await callTool(params?.name ?? '', params?.arguments ?? {})
      return send({ id, result: { content: [{ type: 'text', text: typeof out === 'string' ? out : JSON.stringify(out, null, 2) }] } })
    } catch (err) {
      return send({ id, result: { content: [{ type: 'text', text: (err as Error).message }], isError: true } })
    }
  }
  send({ id, error: { code: -32601, message: `Unknown method ${method}` } })
}

createInterface({ input: process.stdin }).on('line', (line) => {
  let msg: Message
  try {
    msg = JSON.parse(line)
  } catch {
    return
  }
  void handle(msg)
})
