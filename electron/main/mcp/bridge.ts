import { appendFileSync, chmodSync, existsSync, readFileSync, renameSync, rmSync } from 'node:fs'
import { createServer, type Server } from 'node:net'
import { join } from 'node:path'
import { INBOX_QUEUE, SOCKET } from './wire'

/** Runs one tool; `now` is when the outside tool made the call. `token` is set only for an agent run of the app. */
export type Handle = (tool: string, args: unknown, now: Date, token?: string) => Promise<unknown>

const MAX_LINE = 200_000

/** The app's side of the MCP server: a socket only this user can open, one JSON request and reply per connection. */
export function startBridge(dir: string, handle: Handle): { ready: Promise<void>; close: () => void } {
  const path = join(dir, SOCKET)
  rmSync(path, { force: true })
  const server: Server = createServer((socket) => {
    let buf = ''
    socket.setEncoding('utf8')
    socket.on('error', () => {})
    socket.on('data', (d) => {
      buf += d
      if (buf.length > MAX_LINE) return void socket.destroy()
      const end = buf.indexOf('\n')
      if (end < 0) return
      const line = buf.slice(0, end)
      buf = ''
      void (async () => {
        try {
          const { tool, args, token } = JSON.parse(line)
          socket.end(`${JSON.stringify({ ok: true, result: await handle(String(tool), args, new Date(), typeof token === 'string' ? token : undefined) })}\n`)
        } catch (err) {
          socket.end(`${JSON.stringify({ ok: false, error: (err as Error).message })}\n`)
        }
      })()
    })
  })
  const ready = new Promise<void>((resolve) => {
    server.on('error', (err) => {
      console.error('[mcp]', err.message)
      resolve()
    })
    server.listen(path, () => {
      chmodSync(path, 0o600)
      resolve()
    })
  })
  return {
    ready,
    close: () => {
      server.close()
      rmSync(path, { force: true })
    }
  }
}

/** Applies what was queued while the app was closed. A line that fails is set aside, not retried. */
export async function importQueue(dir: string, handle: Handle): Promise<number> {
  const queue = join(dir, INBOX_QUEUE)
  const taken = `${queue}.importing`
  // A leftover from a crash mid-import goes first; renaming keeps new writes out of the batch.
  if (!existsSync(taken)) {
    if (!existsSync(queue)) return 0
    renameSync(queue, taken)
  }
  let done = 0
  for (const line of readFileSync(taken, 'utf8').split('\n')) {
    if (!line.trim()) continue
    try {
      const { tool, args, at } = JSON.parse(line)
      await handle(String(tool), args, new Date(at))
      done++
    } catch (err) {
      appendFileSync(join(dir, 'mcp-inbox.failed.jsonl'), `${JSON.stringify({ line, error: (err as Error).message })}\n`, { mode: 0o600 })
    }
  }
  rmSync(taken, { force: true })
  return done
}
