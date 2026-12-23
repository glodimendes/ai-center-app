import { EventEmitter } from 'node:events'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { hostDashboards } from '../electron/main/dashboard-view'

vi.mock('electron', () => {
  const ses = { webRequest: { onBeforeRequest() {} }, setPermissionRequestHandler() {}, setPermissionCheckHandler() {}, setDevicePermissionHandler() {}, on() {}, setProxy: () => Promise.resolve() }
  return { app: {}, webContents: {}, session: { fromPartition: () => ses } }
})

function page() {
  const host = Object.assign(new EventEmitter(), { isDestroyed: () => false, send: vi.fn() })
  const guest = Object.assign(new EventEmitter(), {
    id: 7,
    debugger: new EventEmitter(),
    setWindowOpenHandler() {},
    setWebRTCIPHandlingPolicy() {},
    isDestroyed: () => false,
    forcefullyCrashRenderer: vi.fn()
  })
  hostDashboards(host as never)
  host.emit('did-attach-webview', {}, guest)
  const navigate = () => guest.emit('will-frame-navigate', { preventDefault() {} })
  const devtools = (method = 'Page.frameAttached') => guest.debugger.emit('message', {}, method, {})
  return { host, guest, navigate, devtools }
}

describe('what a dashboard page may make the app handle', () => {
  it('counts refused navigations, DevTools events and console lines together, and ends the page', () => {
    // A frozen clock keeps all 201 events inside one counting window, however slow the machine
    vi.useFakeTimers({ now: new Date('2026-01-05T09:00:00Z') })
    onTestFinished(() => { vi.useRealTimers() })
    const { host, guest, navigate, devtools } = page()
    for (let i = 0; i < 100; i++) {
      navigate()
      devtools()
    }
    expect(guest.forcefullyCrashRenderer).not.toHaveBeenCalled()
    guest.emit('console-message', { message: 'x' })
    expect(guest.forcefullyCrashRenderer).toHaveBeenCalledTimes(1)
    expect(host.send).toHaveBeenCalledWith('dashboard-page', { id: 7, stopped: 'flood' })
  })

  it('does not count the events of the app resizing its window', () => {
    const { guest, devtools } = page()
    for (let i = 0; i < 3000; i++) devtools('Page.frameResized')
    expect(guest.forcefullyCrashRenderer).not.toHaveBeenCalled()
  })
})
