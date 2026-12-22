import { spawn } from 'node:child_process'
import { app } from 'electron'
import type { ExecutorHandlers } from './worker'

type Method = keyof ExecutorHandlers
export type WorkerRequest = { id: number; method: Method; args: unknown[] }
type Reply = { id: number; result?: unknown; error?: string } | { ready: true }

export class ExecutorClient {
  private child = spawn(process.execPath, [...(app.isPackaged ? [] : [app.getAppPath()]), '--ai-center-executor'], {
    stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
    serialization: 'advanced'
  })
  private sequence = 0
  private pending = new Map<number, (reply: Reply) => void>()
  private ready: Promise<void>

  constructor() {
    this.ready = new Promise((resolve, reject) => {
      const startup = setTimeout(() => {
        this.close()
        offline()
      }, 15_000)
      const offline = () => {
        clearTimeout(startup)
        reject(new Error('The Google executor is unavailable. Restart AI Center.'))
        for (const [id, callback] of this.pending) {
          callback({ id, error: 'The Google executor stopped. Check Google for any unconfirmed action before restarting AI Center.' })
        }
      }
      this.child.on('error', offline)
      this.child.on('disconnect', offline)
      this.child.on('exit', offline)
      this.child.on('message', (reply: Reply) => {
        if ('ready' in reply) {
          clearTimeout(startup)
          resolve()
        } else this.pending.get(reply.id)?.(reply)
      })
    })
  }

  async call<M extends Method>(method: M, ...args: Parameters<ExecutorHandlers[M]>): Promise<Awaited<ReturnType<ExecutorHandlers[M]>>> {
    await this.ready
    if (!this.child.connected) throw new Error('The Google executor is unavailable. Restart AI Center.')
    const id = ++this.sequence
    return new Promise<Awaited<ReturnType<ExecutorHandlers[M]>>>((resolve, reject) => {
      this.pending.set(id, (reply) => {
        this.pending.delete(id)
        if ('ready' in reply) return
        if (reply.error) reject(new Error(reply.error))
        else resolve(reply.result as Awaited<ReturnType<ExecutorHandlers[M]>>)
      })
      this.child.send({ id, method, args }, (error) => {
        if (error) this.pending.get(id)?.({ id, error: 'Could not reach the Google executor. Check Google for any unconfirmed action.' })
      })
    })
  }

  close() {
    if (this.child.connected) this.child.disconnect()
  }
}
