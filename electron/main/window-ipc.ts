import type { IpcMain, IpcMainInvokeEvent, WebContents } from 'electron'

/** The part of a window the check needs, so tests can pass a fake. */
type Window = { webContents: Pick<WebContents, 'mainFrame'>; close(): void } | null

/** The window's own top document, never a frame or a page inside it. */
const sentBy = (event: IpcMainInvokeEvent, window: Window) => !!window && event.sender === window.webContents && event.senderFrame === window.webContents.mainFrame

/** `api` is the main window's alone. Quick capture has its own channel, which can only save to the inbox and close. */
export function handleWindowIpc(ipc: Pick<IpcMain, 'handle'>, main: () => Window, capture: () => Window, api: (method: string, ...args: unknown[]) => unknown) {
  ipc.handle('api', (event, method: string, ...args: unknown[]) => {
    if (!sentBy(event, main())) throw new Error('Use the main app window.')
    return api(method, ...args)
  })
  ipc.handle('capture', (event, text: unknown) => {
    const window = capture()
    if (!sentBy(event, window)) throw new Error('Use the capture window.')
    // No text means close.
    if (text === null) return window!.close()
    return api('addInbox', String(text))
  })
}
