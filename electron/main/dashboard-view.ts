// The host of a project's own page: a <webview> in a session of its own that reaches nothing. Layers: the page's
// CSP, a proxy that leads nowhere, every request cancelled, every permission denied, no WebRTC in any frame and
// no DNS prefetching. A page that closes, moves, hangs or floods the app is ended.
import { app, session, webContents, type WebContents } from 'electron'
import { DASHBOARD_PARTITION, PAGE_BOOT, PAGE_REQUEST, PAGE_REQUEST_MAX, heartbeat, messageLimit, type PageNews, type PageStop } from '@shared/dashboard-view'

/**
 * Before the app is ready. DNS prefetching is off: `<link rel="dns-prefetch">` looks a name up past the proxy, the
 * request filter and the CSP, so a page could send data out in it. A sandboxed child frame in a process of its own would miss PAGE_BOOT: its script runs,
 * with WebRTC, without waiting for the app, which can only end the page afterwards. So such frames stay in the
 * page's process. Check again after an Electron upgrade (docs/dashboard.md).
 */
export function dashboardSwitches() {
  app.commandLine.appendSwitch('disable-features', 'IsolateSandboxedIframes')
  app.commandLine.appendSwitch('blink-settings', 'dnsPrefetchingEnabled=false')
}

let locked: Promise<void> | undefined
function lockSession() {
  const ses = session.fromPartition(DASHBOARD_PARTITION)
  ses.webRequest.onBeforeRequest((details, done) => done({ cancel: !details.url.startsWith('data:') }))
  ses.setPermissionRequestHandler((_contents, _permission, done) => done(false))
  ses.setPermissionCheckHandler(() => false)
  ses.setDevicePermissionHandler(() => false)
  ses.on('will-download', (e) => e.preventDefault())
  // Nothing listens on port 9; `<-loopback>` sends this Mac's own addresses there too.
  return ses.setProxy({ proxyRules: 'http://127.0.0.1:9', proxyBypassRules: '<-loopback>' })
}

/** The only webview this window may hold is a dashboard page's, starting blank; `loadDashboard` fills it. */
export function hostDashboards(host: WebContents) {
  locked ??= lockSession()
  host.on('will-attach-webview', (e, prefs, params) => {
    if (params.partition !== DASHBOARD_PARTITION || params.src !== 'about:blank') return e.preventDefault()
    delete prefs.preload
    Object.assign(prefs, { nodeIntegration: false, nodeIntegrationInSubFrames: false, contextIsolation: true, sandbox: true, webSecurity: true, webviewTag: false, disableDialogs: true, navigateOnDragDrop: false })
  })
  host.on('did-attach-webview', (_e, guest) => {
    guest.setWindowOpenHandler(() => ({ action: 'deny' }))
    guest.setWebRTCIPHandlingPolicy('disable_non_proxied_udp')
    // The page stays where it was put (CSP doesn't cover navigation), and no child frame goes anywhere.
    guest.on('will-frame-navigate', (e) => e.preventDefault())
    watchPage(host, guest)
  })
}

/** Ends a page that stops being the page the app loaded, or that floods it, and tells the window why. */
function watchPage(host: WebContents, guest: WebContents) {
  const id = guest.id
  const tooMany = messageLimit()
  let arrived = false
  let ended = false
  let stopBeat: (() => void) | undefined
  const tell = (news: PageNews) => {
    if (!host.isDestroyed()) host.send('dashboard-page', news)
  }
  const stop = (why: PageStop) => {
    if (ended) return
    ended = true
    stopBeat?.()
    tell({ id, stopped: why })
    if (!guest.isDestroyed()) guest.forcefullyCrashRenderer()
  }
  const count = () => {
    if (!ended && tooMany(Date.now())) stop('flood')
    return !ended
  }
  // Electron hands each of these on to the window: a page that repeats one would keep the whole app busy.
  for (const event of ['console-message', 'page-title-updated', 'page-favicon-updated'] as const) {
    guest.removeAllListeners(event as 'console-message')
  }
  guest.on('page-title-updated', count)
  guest.on('page-favicon-updated', count)
  // Refused navigations and the DevTools events about frames cost the app too: endless frames would freeze it.
  guest.on('will-frame-navigate', count)
  guest.debugger.on('message', (_e, method) => {
    // Resizing the app's window sends these, not the page.
    if (method !== 'Page.frameResized') count()
  })
  guest.on('console-message', (e) => {
    if (count() && e.message.startsWith(PAGE_REQUEST) && e.message.length <= PAGE_REQUEST.length + PAGE_REQUEST_MAX) tell({ id, said: e.message })
  })
  // The first document with an address of its own is the page; anything after it is somewhere else.
  guest.on('did-navigate', (_e, url) => {
    if (arrived) stop('moved')
    else arrived = url.startsWith('data:')
  })
  guest.on('did-finish-load', () => {
    if (arrived && !ended) stopBeat ??= heartbeat(() => guest.executeJavaScript('0'), () => stop('hung'))
  })
  guest.on('unresponsive', () => stop('hung'))
  guest.on('render-process-gone', () => stop('stopped'))
  guest.once('destroyed', () => stop('stopped'))
}

export async function loadDashboard(host: WebContents, id: number, document: string) {
  const guest = webContents.fromId(id)
  if (!guest || guest.getType() !== 'webview' || guest.hostWebContents !== host) throw new Error('Not a dashboard page.')
  await locked
  if (!guest.debugger.isAttached()) {
    // Without the boot script the page must not run: any sign that it may be missing ends the page.
    const stop = () => {
      if (!guest.isDestroyed()) guest.forcefullyCrashRenderer()
    }
    guest.debugger.attach('1.3')
    guest.debugger.on('detach', stop)
    guest.debugger.on('message', (_e, method, params) => {
      if (method === 'Target.attachedToTarget' && params.targetInfo.type === 'iframe') stop()
    })
    await guest.debugger.sendCommand('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: true, flatten: true })
    await guest.debugger.sendCommand('Page.enable')
    await guest.debugger.sendCommand('Page.addScriptToEvaluateOnNewDocument', { source: PAGE_BOOT, runImmediately: true })
  }
  await guest.loadURL(`data:text/html;charset=utf-8;base64,${Buffer.from(document).toString('base64')}`)
}
