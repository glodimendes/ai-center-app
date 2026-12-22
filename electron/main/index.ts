import { sweepVaultSearch } from './mcp/retrieval'
import type { CalendarBundle } from '@shared/calendar-bundles'
import { app, BrowserWindow, globalShortcut, ipcMain, nativeTheme } from 'electron'
import { writeSync } from 'node:fs'
import { join } from 'node:path'
import { API_METHODS, type ApiMethod, type AppState } from '@shared/api'
import type { MailAction, MailApproval, MailText } from '@shared/mail-drafts'
import { ExecutorClient } from './executor/client'
import { Controller } from './controller'
import { dashboardSwitches, hostDashboards, loadDashboard } from './dashboard-view'
import { asksForMcp } from './mcp/connect'
import { metrics, startedAt } from './metrics'

// App data stays in the folder from before the rename to "AI Center" (settings, plan cache, sync state).
// Dev builds share the productName with the installed app; keep their settings, caches and sync state apart.
app.setPath('userData', join(app.getPath('appData'), app.isPackaged ? 'AI Center Planner' : 'ai-center-core-dev'))
// A tool asking for the MCP server without ELECTRON_RUN_AS_NODE would otherwise open the app: leave at once.
const stray = asksForMcp(process.argv)
if (stray) writeSync(2, 'AI Center: to run the MCP server, set ELECTRON_RUN_AS_NODE=1 (copy the config again from Settings → Connect AI tools).\n')
// One instance per data folder (so dev and installed stay independent): two would both write the vault.
const executorMode = !stray && process.argv.includes('--ai-center-executor')
const first = !executorMode && !stray && app.requestSingleInstanceLock()
dashboardSwitches()
if (executorMode) void import('./executor/worker').then(({ runWorker }) => runWorker())
else if (!first) app.exit(stray ? 1 : 0)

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
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#1e1e20' : '#f5f5f7',
    webPreferences: { ...webPreferences(), webviewTag: true }
  })
  hostDashboards(main.webContents)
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

app.whenReady().then(async () => {
  if (!first) return
  metrics.init(join(app.getPath('userData'), 'metrics'))
  try {
    sweepVaultSearch(app.getPath('userData'))
  } catch (err) {
    console.error('[vault search] removing stale indexes:', (err as Error).message)
  }
  metrics.event('startup', { phase: 'ready', ms: Date.now() - startedAt, packaged: app.isPackaged })
  const broadcast = (state: AppState) => BrowserWindow.getAllWindows().forEach((w) => w.webContents.send('state', state))
  const executor = new ExecutorClient()
  const googleStatus = await executor.call('status').catch(() => ({ connected: false, account: undefined }))
  controller = new Controller(executor, googleStatus, broadcast, (channel, payload) => BrowserWindow.getAllWindows().forEach((w) => w.webContents.send(channel, payload)), () => {
    if (!main) createMain()
    if (main?.isMinimized()) main.restore()
    main?.show()
    main?.focus()
  })

  ipcMain.handle('mail-review', (event, request: { id: string; action: MailAction; text: MailText } | null) => {
    if (!main || event.sender !== main.webContents || event.senderFrame !== main.webContents.mainFrame) throw new Error('Use the main app window.')
    return request ? executor.call('reviewMail', request.id, request.action, request.text) : executor.call('listMail')
  })
  ipcMain.handle('mail-discard', (event, id: string) => {
    if (!main || event.sender !== main.webContents || event.senderFrame !== main.webContents.mainFrame) throw new Error('Use the main app window.')
    return executor.call('discardMail', id)
  })
  ipcMain.handle('mail-confirm', async (event, approval: MailApproval) => {
    if (!main || event.sender !== main.webContents || event.senderFrame !== main.webContents.mainFrame) throw new Error('Use the main app window.')
    await executor.call('confirmMail', approval)
  })

  ipcMain.handle('calendar-bundles', (event, request: { accept: CalendarBundle } | { reject: string } | null) => {
    if (!main || event.sender !== main.webContents || event.senderFrame !== main.webContents.mainFrame) throw new Error('Use the main app window.')
    if (!request) return controller.listCalendarBundles()
    if ('reject' in request) return controller.rejectCalendarBundle(request.reject)
    return controller.confirmCalendarBundle(request.accept)
  })

  ipcMain.handle('dashboard-load', (event, id: number, document: string) => {
    if (!main || event.sender !== main.webContents || event.senderFrame !== main.webContents.mainFrame) throw new Error('Use the main app window.')
    return loadDashboard(main.webContents, id, document)
  })

  ipcMain.handle('api', async (event, method: ApiMethod, ...args: unknown[]) => {
    // The app's own two windows (quick capture saves through here), never a frame or a page inside them.
    if (![main, capture].some((w) => w && event.sender === w.webContents && event.senderFrame === w.webContents.mainFrame)) throw new Error('Use the app window.')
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
