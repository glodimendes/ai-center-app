// Shared Google sign-in for Gmail and Calendar, with loopback and offline access.
// The app never shows credentials to a model. The Electron parts are passed in.
import { randomBytes } from 'node:crypto'
import { createServer } from 'node:http'
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import type { AddressInfo } from 'node:net'
import { google, type Auth } from 'googleapis'

export const GMAIL_SCOPES = [
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/gmail.compose',
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/calendar.calendarlist.readonly'
]

type GmailCredentials = Auth.Credentials & { email?: string }

export interface GmailAuthDeps {
  tokenFile: string
  /** False when the system can't encrypt: nothing is then saved or read (no plain-text fallback). */
  encryptionAvailable: () => boolean
  encrypt: (json: string) => Buffer
  decrypt: (buf: Buffer) => string
  openUrl: (url: string) => void
}

export const CALLBACK_PATH = '/gmail-oauth-callback'

/** What a request to the loopback listener means: the code (path and state right), a refusal from Google, or nothing to act on. */
export function parseCallback(reqUrl: string, state: string): { code: string } | { error: string } | null {
  let u: URL
  try { u = new URL(reqUrl, 'http://127.0.0.1') } catch { return null }
  if (u.pathname !== CALLBACK_PATH) return null
  if (u.searchParams.get('state') !== state) return null
  const code = u.searchParams.get('code')
  if (code) return { code }
  return { error: u.searchParams.get('error') ?? 'Sign-in failed.' }
}

export class GmailAuth {
  constructor(
    private deps: GmailAuthDeps,
    private clientId?: string,
    private clientSecret?: string
  ) {}

  configure(clientId?: string, clientSecret?: string) {
    this.clientId = clientId
    this.clientSecret = clientSecret
  }

  get configured() {
    return Boolean(this.clientId)
  }

  get connected() {
    const tokens = this.load()
    return Boolean(tokens?.refresh_token && GMAIL_SCOPES.every((scope) => tokens.scope?.split(/\s+/).includes(scope)))
  }

  get account() {
    return this.load()?.email
  }

  private load(): GmailCredentials | null {
    if (!this.deps.encryptionAvailable() || !existsSync(this.deps.tokenFile)) return null
    try {
      return JSON.parse(this.deps.decrypt(readFileSync(this.deps.tokenFile)))
    } catch {
      return null
    }
  }

  private save(tokens: GmailCredentials) {
    if (!this.deps.encryptionAvailable()) throw new Error('This computer cannot encrypt the Gmail sign-in, so it is not stored.')
    writeFileSync(this.deps.tokenFile, this.deps.encrypt(JSON.stringify(tokens)), { mode: 0o600 })
  }

  private client(redirect = 'http://127.0.0.1') {
    return new google.auth.OAuth2(this.clientId, this.clientSecret || undefined, redirect)
  }

  authUrl(client: Auth.OAuth2Client, state: string, challenge: string) {
    return client.generateAuthUrl({ access_type: 'offline', prompt: 'consent', scope: GMAIL_SCOPES, state, code_challenge: challenge, code_challenge_method: 'S256' as never })
  }

  async connect(): Promise<void> {
    if (!this.configured) throw new Error('Add your Gmail OAuth client ID in Settings → Mail first.')
    if (!this.deps.encryptionAvailable()) throw new Error('This computer cannot encrypt the Gmail sign-in, so Gmail is not connected.')
    const server = createServer()
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r))
    const port = (server.address() as AddressInfo).port
    const client = this.client(`http://127.0.0.1:${port}${CALLBACK_PATH}`)
    const state = randomBytes(24).toString('hex')
    const { codeVerifier, codeChallenge } = await client.generateCodeVerifierAsync()
    const code = await new Promise<string>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Sign-in timed out.')), 5 * 60_000)
      server.on('request', (req, res) => {
        // Anything but the exact callback with our state is ignored: the listener keeps waiting for the real one.
        const got = parseCallback(req.url ?? '/', state)
        if (!got) return void res.writeHead(404).end()
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
        res.end(`<body style="font-family:system-ui;padding:40px">${'code' in got ? 'Connected. You can close this tab and return to AI Center.' : 'Sign-in failed.'}</body>`)
        clearTimeout(timeout)
        if ('code' in got) resolve(got.code)
        else reject(new Error(got.error))
      })
      this.deps.openUrl(this.authUrl(client, state, codeChallenge!))
    }).finally(() => server.close())
    const { tokens } = await client.getToken({ code, codeVerifier })
    if (!tokens.refresh_token || !GMAIL_SCOPES.every((scope) => tokens.scope?.split(' ').includes(scope))) {
      throw new Error('Google did not grant offline access and all required permissions. Connect Gmail again and grant all permissions.')
    }
    client.setCredentials(tokens)
    const { data } = await google.gmail({ version: 'v1', auth: client }).users.getProfile({ userId: 'me' }, { timeout: 20_000 })
    if (!data.emailAddress) throw new Error('Google did not return the Gmail account address.')
    this.save({ ...tokens, email: data.emailAddress })
  }

  /** A fresh access token (the library refreshes it from the stored refresh token). */
  async accessToken(): Promise<string> {
    const tokens = this.load()
    if (!tokens || !this.connected) throw new Error('Reconnect Google in Settings → Mail to grant all required permissions.')
    const c = this.client()
    c.setCredentials(tokens)
    let token: string | null | undefined
    try {
      ({ token } = await c.getAccessToken())
    } catch {
      throw new Error('Gmail sign-in could not be refreshed. Connect Gmail again in Settings → Mail.')
    }
    if (!token) throw new Error('Gmail sign-in expired. Connect Gmail again in Settings → Mail.')
    // A refresh finishing after disconnect or another sign-in must not restore old credentials.
    const current = this.load()
    if (!current || current.refresh_token !== tokens.refresh_token || current.access_token !== tokens.access_token) {
      throw new Error('Gmail sign-in changed during triage. Start triage again.')
    }
    if (token !== tokens.access_token) this.save({ ...tokens, ...c.credentials })
    return token
  }

  /** Deletes the token file and asks Google to revoke it (one call; a failure is not an error: the file is gone either way). */
  async disconnect(): Promise<void> {
    const tokens = this.load()
    if (existsSync(this.deps.tokenFile)) rmSync(this.deps.tokenFile)
    const t = tokens?.refresh_token ?? tokens?.access_token
    if (t) await this.client().revokeToken(t).catch(() => {})
  }
}

/** The gate for a mail run on the Gmail source: what is still missing, or null. */
export function gmailGate(s: { connected: boolean; trainingOff?: boolean }): string | null {
  const missing = [!s.connected && 'connect Gmail', !s.trainingOff && 'tick "I have turned off model training for this Claude account"'].filter(Boolean)
  return missing.length ? `Gmail source not ready: ${missing.join(' and ')} (Settings → Mail).` : null
}
