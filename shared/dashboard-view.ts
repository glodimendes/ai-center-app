// What the app and a project's own page agree on. The page is untrusted and runs in its own locked session
// (electron/main/dashboard-view.ts).

export const DASHBOARD_PARTITION = 'dashboard'
/** Marks the console line that carries a page's `open` request out: the page has no channel into the app. */
export const PAGE_REQUEST = 'ai-center:open:'

/**
 * Runs in every frame before anything of the page's: no WebRTC (it connects and looks names up past the proxy and
 * the CSP) and no WebTransport. A child frame is then stopped before it parses anything, so none runs a document
 * of its own: `srcdoc` loads never reach `will-frame-navigate`. In the top frame it also hands the page's own
 * `open` messages to the console.
 */
export const PAGE_BOOT = `(() => {
  for (const name of Object.getOwnPropertyNames(window)) if (/^(webkit)?(RTC|WebTransport)/.test(name)) delete window[name]
  if (window !== window.top) return window.stop()
  const log = console.log.bind(console)
  const json = JSON.stringify
  addEventListener('message', (e) => {
    if (e.source !== window || !e.data || e.data.type !== 'open') return
    const line = json(e.data)
    if (line.length <= 500) log(${JSON.stringify(PAGE_REQUEST)} + line)
  })
})()`
