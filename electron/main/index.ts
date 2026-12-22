import type { CalendarBundle } from '@shared/calendar-bundles'
import { app, BrowserWindow, globalShortcut, ipcMain, nativeTheme } from 'electron'
import { writeSync } from 'node:fs'
import { join } from 'node:path'
import { API_METHODS, type ApiMethod, type AppState } from '@shared/api'
import type { MailAction, MailApproval, MailText } from '@shared/mail-drafts'
import { MailExecutor } from './executor/mail'
import { MailDrafts } from './mail/drafts'
import { Controller } from './controller'
import { asksForMcp } from './mcp/connect'
import { metrics, startedAt } from './metrics'

// App data stays in the folder from before the rename to "AI Center" (settings, plan cache, sync state).
// Dev builds share the productName with the installed app; keep their settings, caches and sync state apart.
app.setPath('userData', join(app.getPath('appData'), app.isPackaged ? 'AI Center Planner' : 'ai-center-core-dev'))
// A tool asking for the MCP server without ELECTRON_RUN_AS_NODE would otherwise open the app: leave at once.
const stray = asksForMcp(process.argv)
if (stray) writeSync(2, 'AI Center: to run the MCP server, set ELECTRON_RUN_AS_NODE=1 (copy the config again from Settings → Connect AI tools).\n')
// One instance per data folder (so dev and installed stay independent): two would both write the vault.
const first = !stray && app.requestSingleInstanceLock()
if (!first) app.exit(stray ? 1 : 0)

let main: BrowserWindow | null = null
let capture: BrowserWindow | null = null
let controller: Controller
let lastFocusRefresh = 0

function load(win: BrowserWindow, hash = '') {
  if (process.env.ELECTRON_RENDERER_URL) void win.loadURL(`${process.env.ELECTRON_RENDERER_URL}#${hash}`)
  else void win.loadFile(join(import.meta.dirname, '../renderer/index.html'), { hash })
}

const webPreferences = () => ({
  preload: join(import.meta.dirname, '../preload/index.cjs'),
  contextIsolation: true,
  sandbox: false
})

function createMain() {
  main = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 640,
    minHeight: 480,
    title: 'AI Center',
    titleBarStyle: 'hiddenInset',
    // Pinned so the collapsed sidebar (84 px in App.tsx) has the same 12 px on both sides of the three buttons (60 px, measured).
    trafficLightPosition: { x: 12, y: 20 },
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#0e0f13' : '#fafafa',
    webPreferences: webPreferences()
  })
  load(main)
  main.on('focus', () => {
    // Coming back to the window refreshes the calendar, at most once a minute (each refresh runs the helper).
    if (Date.now() - lastFocusRefresh < 60_000) return
    lastFocusRefresh = Date.now()
    void controller.refreshCalendar().catch(() => {})
  })
  main.on('closed', () => (main = null))
}

function openCapture() {
  if (capture) return capture.focus()
  capture = new BrowserWindow({
    width: 560,
    height: 120,
    frame: false,
    resizable: false,
    alwaysOnTop: true,
    vibrancy: 'popover',
    transparent: true,
    webPreferences: webPreferences()
  })
  load(capture, 'capture')
  capture.on('blur', () => capture?.close())
  capture.on('closed', () => (capture = null))
}

app.on('second-instance', () => {
  if (!app.isReady()) return
  if (!main) createMain()
  if (main?.isMinimized()) main.restore()
  main?.show()
  app.focus({ steal: true })
})

app.whenReady().then(() => {
  if (!first) return
  metrics.init(join(app.getPath('userData'), 'metrics'))
  metrics.event('startup', { phase: 'ready', ms: Date.now() - startedAt, packaged: app.isPackaged })
  const broadcast = (state: AppState) => BrowserWindow.getAllWindows().forEach((w) => w.webContents.send('state', state))
  controller = new Controller(broadcast, (channel, payload) => BrowserWindow.getAllWindows().forEach((w) => w.webContents.send(channel, payload)), () => {
    if (!main) createMain()
    if (main?.isMinimized()) main.restore()
    main?.show()
    main?.focus()
  })

  // An unpackaged smoke test can use a loopback mailbox with no real credentials.
  const testPort = !app.isPackaged && process.env.AI_CENTER_TEST_GMAIL_PORT
  const testing = typeof testPort === 'string' && /^\d{1,5}$/.test(testPort) && Number(testPort) > 0 && Number(testPort) <= 65535
  const drafts = testing ? new MailDrafts(join(app.getPath('userData'), 'test-mail-drafts.json')) : controller.mailDrafts
  const account = testing ? () => 'fixture@example.invalid' : controller.gmailExecutorAccount
  const executor = new MailExecutor(drafts, join(app.getPath('userData'), testing ? 'test-mail-audit.jsonl' : 'mail-audit.jsonl'),
    account, testing ? async () => 'fixture-token' : controller.gmailExecutorToken,
    testing ? `http://127.0.0.1:${testPort}` : undefined)
  ipcMain.handle('mail-review', (event, request: { id: string; action: MailAction; text: MailText } | null) => {
    if (!main || event.sender !== main.webContents || event.senderFrame !== main.webContents.mainFrame) throw new Error('Use the main app window.')
    return request ? executor.review(request.id, request.action, request.text) : drafts.list().filter((draft) => draft.account === account())
  })
  ipcMain.handle('mail-discard', (event, id: string) => {
    if (!main || event.sender !== main.webContents || event.senderFrame !== main.webContents.mainFrame) throw new Error('Use the main app window.')
    const draft = drafts.list().find((item) => item.id === id && item.account === account())
    if (!draft) throw new Error('This draft is no longer available.')
    drafts.consume(draft)
  })
  ipcMain.handle('mail-confirm', async (event, approval: MailApproval) => {
    if (!main || event.sender !== main.webContents || event.senderFrame !== main.webContents.mainFrame) throw new Error('Use the main app window.')
    await executor.execute(approval)
  })

  ipcMain.handle('calendar-bundles', (event, request: { accept: CalendarBundle } | { reject: string } | null) => {
    if (!main || event.sender !== main.webContents || event.senderFrame !== main.webContents.mainFrame) throw new Error('Use the main app window.')
    if (!request) return controller.calendarExecutor.list()
    if ('reject' in request) return controller.calendarExecutor.reject(request.reject)
    return controller.confirmCalendarBundle(request.accept)
  })

  ipcMain.handle('api', async (_e, method: ApiMethod, ...args: unknown[]) => {
    // Only the public API: the controller's internal methods (restore, computePlan…) are not reachable.
    if (!Object.hasOwn(API_METHODS, method)) throw new Error(`Unknown method ${method}`)
    const fn = controller[method] as (...a: unknown[]) => Promise<unknown>
    // Which calls happen and how long they take (the usage log skips its own and the per-keystroke ones).
    return method === 'track' ? fn.apply(controller, args) : metrics.time('ipc', () => fn.apply(controller, args), { method })
  })

  createMain()
  main?.once('ready-to-show', () => metrics.event('startup', { phase: 'window', ms: Date.now() - startedAt }))
  main?.webContents.once('did-finish-load', () => metrics.event('startup', { phase: 'loaded', ms: Date.now() - startedAt }))
  globalShortcut.register('CommandOrControl+Shift+Space', openCapture)
  void controller.refreshCalendar().catch(() => {})

  app.on('activate', () => {
    if (!main) createMain()
  })
})

// Quitting when the last window closes keeps "nothing running when closed".
app.on('window-all-closed', () => app.quit())

app.on('will-quit', (e) => {
  globalShortcut.unregisterAll()
  if (controller) {
    e.preventDefault()
    void controller.dispose().finally(() => {
      controller = undefined as unknown as Controller
      metrics.close()
      app.exit(0)
    })
  }
})
