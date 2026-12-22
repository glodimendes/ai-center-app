// How the executor orders requests. Reads never wait; writes go one at a time; a sign-in (which can take
// minutes) holds up nothing but another sign-in or a sign-out. No Electron imports.

/** Methods that only read Google (or local drafts) and change nothing the other requests depend on. */
const READS = new Set(['status', 'calendars', 'events', 'mailSnapshot', 'listMail'])
const SIGN_IN = new Set(['configure', 'connect'])

export function createLanes() {
  let writes: Promise<unknown> = Promise.resolve()
  let auth: Promise<unknown> = Promise.resolve()
  return <T>(method: string, fn: () => T | Promise<T>): Promise<T> => {
    if (READS.has(method)) return Promise.resolve().then(fn)
    if (SIGN_IN.has(method)) {
      const run = auth.then(fn)
      auth = run.catch(() => {})
      return run
    }
    // Signing out waits for a sign-in under way (it would sign in again afterwards) and the next one waits for it.
    const before = method === 'disconnect' ? Promise.all([writes, auth]) : writes
    const run = before.then(fn)
    writes = run.catch(() => {})
    if (method === 'disconnect') auth = writes
    return run
  }
}

type Reply = { id: number; result?: unknown; error?: string }

/** Answers every request, including one for a method that doesn't exist. */
export function serve(operations: object, send: (reply: Reply) => void) {
  const lane = createLanes()
  return async ({ id, method, args }: { id: number; method: string; args: unknown[] }) => {
    if (!Object.hasOwn(operations, method)) return send({ id, error: 'The Google executor doesn’t know that request.' })
    try {
      const call = (operations as Record<string, (...args: unknown[]) => unknown>)[method]
      send({ id, result: await lane(method, () => call(...args)) })
    } catch (error) {
      // Google client errors can carry request configuration and credentials.
      send({ id, error: error instanceof Error ? error.message : 'Google operation failed.' })
    }
  }
}
