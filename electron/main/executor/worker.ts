import { app, safeStorage, shell } from 'electron'
import { join } from 'node:path'
import type { CalendarBundle } from '@shared/calendar-bundles'
import type { MailAction, MailApproval, MailDraft, MailText } from '@shared/mail-drafts'
import { GoogleCalendar } from '../calendar/google'
import { GmailAuth } from '../mail/gmail-auth'
import { GmailMcpClient, prefetchGmail } from '../mail/gmail-mcp'
import { MailDrafts } from '../mail/drafts'
import { CalendarExecutor } from './calendar'
import { MailExecutor } from './mail'
import type { WorkerRequest } from './client'

export type BundleContext = { scope?: string; protectedNames: string[] }

function handlers() {
  const dir = app.getPath('userData')
  const auth = new GmailAuth({
    tokenFile: join(dir, 'gmail-tokens.bin'),
    encryptionAvailable: () => safeStorage.isEncryptionAvailable(),
    encrypt: (value) => safeStorage.encryptString(value),
    decrypt: (value) => safeStorage.decryptString(value),
    openUrl: (url) => void shell.openExternal(url)
  })
  const status = () => ({ connected: auth.connected, account: auth.account })
  const google = new GoogleCalendar(auth)
  const port = !app.isPackaged && process.env.AI_CENTER_TEST_GMAIL_PORT
  const fixture = typeof port === 'string' && /^\d{1,5}$/.test(port) && Number(port) > 0 && Number(port) <= 65535
  const drafts = new MailDrafts(join(dir, fixture ? 'test-mail-drafts.json' : 'mail-drafts.json'))
  const account = () => fixture ? 'fixture@example.invalid' : auth.account
  const mail = new MailExecutor(drafts, join(dir, fixture ? 'test-mail-audit.jsonl' : 'mail-audit.jsonl'),
    account, fixture ? async () => 'fixture-token' : () => auth.accessToken(), fixture ? `http://127.0.0.1:${port}` : undefined)
  let context: BundleContext = { protectedNames: [] }
  let generation = 0
  const bundles = new CalendarExecutor(google,
    () => context.scope && auth.connected ? JSON.stringify([context.scope, auth.account, generation]) : undefined,
    () => context.protectedNames, join(dir, 'calendar-audit.jsonl'))
  return {
    status,
    async connect(id?: string, secret?: string) {
      auth.configure(id, secret)
      await auth.connect()
      mail.invalidate()
      generation++
      return status()
    },
    async disconnect() {
      mail.invalidate()
      generation++
      await auth.disconnect()
      return status()
    },
    configure: (id?: string, secret?: string) => auth.configure(id, secret),
    async mailSnapshot(query?: string) {
      const account = auth.account
      const source = await prefetchGmail(new GmailMcpClient(() => auth.accessToken()), { query })
      const list = source.list()
      return { account, list, messages: list.map(({ id }) => source.get(id)) }
    },
    proposeMail: (draft: MailDraft) => drafts.propose(draft),
    listMail: () => drafts.list().filter((draft) => draft.account === account()),
    discardMail(id: string) {
      const draft = drafts.list().find((item) => item.id === id && item.account === account())
      if (!draft) throw new Error('This draft is no longer available.')
      drafts.consume(draft)
    },
    reviewMail: (id: string, action: MailAction, text: MailText) => mail.review(id, action, text),
    confirmMail: (approval: MailApproval) => mail.execute(approval),
    calendars: google.calendars.bind(google),
    events: google.events.bind(google),
    insert: google.insert.bind(google),
    patch: google.patch.bind(google),
    remove: google.remove.bind(google),
    userInsert: google.userInsert.bind(google),
    userUpdate: google.userUpdate.bind(google),
    userRemove: google.userRemove.bind(google),
    proposeBundle(next: BundleContext, changes: unknown, source?: 'Chat') {
      context = next
      return bundles.propose(changes, source)
    },
    listBundles(next: BundleContext) {
      context = next
      return bundles.list()
    },
    rejectBundle(next: BundleContext, id: string) {
      context = next
      bundles.reject(id)
    },
    approveBundle(next: BundleContext, bundle: CalendarBundle) {
      context = next
      return bundles.approve(bundle)
    },
    confirmBundle(next: BundleContext, bundle: CalendarBundle, ticket: string) {
      context = next
      return bundles.execute(bundle, ticket)
    }
  }
}

export type ExecutorHandlers = ReturnType<typeof handlers>

export async function runWorker() {
  if (!process.send || !process.connected) return app.exit(1)
  app.dock?.hide()
  process.on('disconnect', () => app.exit(0))
  await app.whenReady()
  const operations = handlers()
  let queue = Promise.resolve()
  process.on('message', (request: WorkerRequest) => {
    queue = queue.then(async () => {
      const { id, method, args } = request
      if (!Object.hasOwn(operations, method)) return
      try {
        const call = operations[method] as (...args: unknown[]) => unknown
        process.send?.({ id, result: await call(...args) })
      } catch (error) {
        // Google client errors can carry request configuration and credentials.
        const message = error instanceof Error ? error.message : 'Google operation failed.'
        process.send?.({ id, error: message })
      }
    })
  })
  process.send({ ready: true })
}
