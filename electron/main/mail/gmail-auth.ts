// Gmail sign-in with the user's own Personal-mode OAuth client: loopback, gmail.readonly only, offline access. Its tokens live in
// their own file (never the calendar's). The app never shows them to a model. The Electron parts are passed in.
import { randomBytes } from 'node:crypto'
import { createServer } from 'node:http'
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import type { AddressInfo } from 'node:net'
import { google, type Auth } from 'googleapis'

export const GMAIL_SCOPES = ['https://www.googleapis.com/auth/gmail.readonly']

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
    return this.load() !== null
  }

  private load(): Auth.Credentials | null {
    if (!this.deps.encryptionAvailable() || !existsSync(this.deps.tokenFile)) return null
    try {
      return JSON.parse(this.deps.decrypt(readFileSync(this.deps.tokenFile)))
    } catch {
      return null
    }
  }

  private save(tokens: Auth.Credentials) {
    if (!this.deps.encryptionAvailable()) throw new Error('This computer cannot encrypt the Gmail sign-in, so it is not stored.')
    writeFileSync(this.deps.tokenFile, this.deps.encrypt(JSON.stringify(tokens)), { mode: 0o600 })
  }

  private client(redirect = 'http://127.0.0.1') {
    const c = new google.auth.OAuth2(this.clientId, this.clientSecret || undefined, redirect)
    c.on('tokens', (t) => this.save({ ...c.credentials, ...t }))
    return c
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
    this.save(tokens)
  }

  /** A fresh access token (the library refreshes it from the stored refresh token). */
  async accessToken(): Promise<string> {
    const tokens = this.load()
    if (!tokens) throw new Error('Gmail is not connected.')
    const c = this.client()
    c.setCredentials(tokens)
    const { token } = await c.getAccessToken()
    if (!token) throw new Error('Gmail sign-in expired. Connect Gmail again.')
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
