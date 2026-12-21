// Per-run sessions: a random token the MCP server sends with every call, and the role's allowlist the app checks on each one.
// Enforcement lives here, not in the prompt. No Electron imports.
import { randomBytes, randomUUID } from 'node:crypto'
import type { AgentCall } from '@shared/agents'
import type { Role } from '@shared/roles'

/** Tools only a session can reach. Outside tools never see them. */
export const SESSION_ONLY_TOOLS = ['mail_list', 'mail_get', 'propose_mail_draft', 'calendar_targets', 'propose_calendar_bundle']

export type SessionState = 'pending' | 'armed' | 'closed'

export interface Session {
  token: string
  runId: string
  roleId: string
  tools: string[]
  expiresAt: number
  state: SessionState
  calls: AgentCall[]
}

export type Authorized = { ok: true; session: Session } | { ok: false; reason: string; session?: Session }

const MAX_CALLS = 200

export class SessionStore {
  private byToken = new Map<string, Session>()

  create(role: Pick<Role, 'id' | 'tools'>, ttlMs: number, now = Date.now()): Session {
    const s: Session = { token: randomBytes(32).toString('hex'), runId: randomUUID(), roleId: role.id, tools: [...role.tools], expiresAt: now + ttlMs, state: 'pending', calls: [] }
    this.byToken.set(s.token, s)
    return s
  }

  find(token: string | undefined) {
    return token ? this.byToken.get(token) : undefined
  }

  /** Mail is released only after the run's tool list was checked. */
  arm(token: string) {
    const s = this.find(token)
    if (s && s.state === 'pending') s.state = 'armed'
  }

  close(token: string) {
    const s = this.find(token)
    if (s) s.state = 'closed'
  }

  /** Is this token alive? (Used when the MCP server asks which tools to list; not logged as a call.) */
  alive(token: string | undefined, now = Date.now()): Session | undefined {
    const s = this.find(token)
    return s && s.state !== 'closed' && now <= s.expiresAt ? s : undefined
  }

  /** The one check every session call passes. A refusal is logged on the run, and says why. */
  authorize(token: string | undefined, tool: string, now = Date.now()): Authorized {
    const s = this.find(token)
    if (!s) return { ok: false, reason: 'Unknown session token.' }
    const refuse = (reason: string): Authorized => {
      this.log(s, { tool, allowed: false, reason, at: new Date(now).toISOString() })
      return { ok: false, reason, session: s }
    }
    if (s.state === 'closed') return refuse('The session is closed.')
    if (now > s.expiresAt) {
      s.state = 'closed'
      return refuse('The session has expired.')
    }
    if (!s.tools.includes(tool)) return refuse(`The ${s.roleId} role may not use ${tool}.`)
    // Every role tool waits for the tool check, not only mail: an unchecked process must not write to the feed.
    if (s.state !== 'armed') return refuse('The session is released only after the tool check passed.')
    this.log(s, { tool, allowed: true, at: new Date(now).toISOString() })
    return { ok: true, session: s }
  }

  private log(s: Session, call: AgentCall) {
    if (s.calls.length < MAX_CALLS) s.calls.push(call)
  }
}
