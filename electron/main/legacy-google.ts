// Earlier versions signed in to Google Calendar separately: a token file and two settings keys. Nothing reads them to
// sign in any more, and they stay on disk until the user removes them.
import { existsSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import type { Settings } from '@shared/types'

const KEYS = ['googleClientId', 'googleClientSecret']
const tokenFile = (dataDir: string) => join(dataDir, 'google-tokens.bin')

export const hasOldGoogleSignIn = (dataDir: string, settings: Settings) => existsSync(tokenFile(dataDir)) || KEYS.some((key) => key in settings)

export const withoutOldGoogleKeys = (settings: Settings) =>
  Object.fromEntries(Object.entries(settings).filter(([key]) => !KEYS.includes(key))) as unknown as Settings

export const removeOldGoogleToken = (dataDir: string) => rmSync(tokenFile(dataDir), { force: true })
