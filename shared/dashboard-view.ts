// What the app and a project's own page agree on. The page is untrusted and runs in its own locked session
// (electron/main/dashboard-view.ts).

export const DASHBOARD_PARTITION = 'dashboard'
/** Marks the console line that carries a page's `open` request out: the page has no channel into the app. */
export const PAGE_REQUEST = 'ai-center:open:'
/** The longest `open` message taken from a page. */
export const PAGE_REQUEST_MAX = 500

/** Why a page was given up: it didn't load, stopped or closed, went to another address, hung or flooded the app. */
export type PageStop = 'load' | 'stopped' | 'moved' | 'hung' | 'flood'
/** What the main process tells the window about one page: a console line that may be an `open` request, or its end. */
export type PageNews = { id: number } & ({ said: string } | { stopped: PageStop })

/** Counts what a page makes the app handle (console lines, title changes, navigations, DevTools events): true once it is too much. */
export function messageLimit() {
  let total = 0
  let recent = 0
  let since = -Infinity
  return (now: number) => {
    if (now - since >= 1000) {
      since = now
      recent = 0
    }
    return ++total > 2000 || ++recent > 200
  }
}

/**
 * Asks a page for an answer and calls `onHang` when one takes 5 seconds. Counted in beats, not clock time, so a
 * Mac that slept doesn't end a page. Returns what stops it.
 */
export function heartbeat(ping: () => Promise<unknown>, onHang: () => void) {
  let waiting = false
  let missed = 0
  const answered = () => void (waiting = false)
  const timer = setInterval(() => {
    if (!waiting) {
      waiting = true
      missed = 0
      ping().then(answered, answered)
    } else if (++missed >= 5) {
      clearInterval(timer)
      onHang()
    }
  }, 1000)
  return () => clearInterval(timer)
}

/**
 * The DNS switch (electron/main/dashboard-view.ts) is not enough: a page's own `x-dns-prefetch-control: on` makes a
 * hovered link look its host name up. Once a document has been told `off`, a later `on` is ignored.
 */
export const DNS_OFF = '<meta http-equiv="x-dns-prefetch-control" content="off">'

/**
 * Runs in every frame before anything of the page's: no WebRTC (it connects and looks names up past the proxy and
 * the CSP) and no WebTransport, and every document is told DNS_OFF's `off`: one the page puts in its own place
 * (a `javascript:` address) has no such line. A child frame is then stopped before it parses anything, so none runs a
 * document of its own: `srcdoc` loads never reach `will-frame-navigate`. In the top frame it also hands the page's own
 * `open` messages to the console.
 */
export const PAGE_BOOT = `(() => {
  for (const name of Object.getOwnPropertyNames(window)) if (/^(webkit)?(RTC|WebTransport)/.test(name)) delete window[name]
  const off = document.createElement('meta')
  off.httpEquiv = 'x-dns-prefetch-control'
  off.content = 'off'
  const root = document.documentElement
  const html = root || document.appendChild(document.createElement('html'))
  html.append(off)
  off.remove()
  if (!root) html.remove()
  if (window !== window.top) return window.stop()
  const log = console.log.bind(console)
  const json = JSON.stringify
  addEventListener('message', (e) => {
    if (e.source !== window || !e.data || e.data.type !== 'open') return
    const line = json(e.data)
    if (line.length <= ${PAGE_REQUEST_MAX}) log(${JSON.stringify(PAGE_REQUEST)} + line)
  })
})()`
