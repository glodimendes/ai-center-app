import { createHash } from 'node:crypto'

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical)
  if (value && typeof value === 'object') {
    const entries = Object.entries(value).filter(([, item]) => item !== undefined)
    return Object.fromEntries(entries.sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
      .map(([key, item]) => [key, canonical(item)]))
  }
  return value
}

export function payloadHash(value: unknown) {
  return createHash('sha256').update(JSON.stringify(canonical(value))).digest('hex')
}

export class Approval {
  private hash: string | undefined
  private expires = Date.now() + 10 * 60_000

  constructor(payload: unknown) {
    this.hash = payloadHash(payload)
  }

  consume(payload: unknown) {
    if (Date.now() >= this.expires || !this.hash || this.hash !== payloadHash(payload)) return false
    this.hash = undefined
    return true
  }
}
