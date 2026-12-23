import { describe, expect, it, vi } from 'vitest'
import { handleWindowIpc } from '../electron/main/window-ipc'

const window = () => ({ webContents: { mainFrame: {} }, close: vi.fn() })
const setup = () => {
  const handlers: Record<string, (event: unknown, ...args: unknown[]) => unknown> = {}
  const main = window()
  const capture = window()
  const api = vi.fn()
  handleWindowIpc({ handle: (channel: string, fn: never) => void (handlers[channel] = fn) }, () => main as never, () => capture as never, api)
  const from = (w: ReturnType<typeof window>, senderFrame: object = w.webContents.mainFrame) => ({ sender: w.webContents, senderFrame })
  return { handlers, main, capture, api, from }
}

describe('window IPC', () => {
  it('takes the generic API from the main window only, not from capture or a frame', () => {
    const { handlers, main, capture, api, from } = setup()
    expect(() => handlers.api(from(capture), 'addInbox', 'x')).toThrow('main app window')
    expect(() => handlers.api(from(main, {}), 'addInbox', 'x')).toThrow('main app window')
    expect(api).not.toHaveBeenCalled()
    handlers.api(from(main), 'addInbox', 'x')
    expect(api).toHaveBeenCalledWith('addInbox', 'x')
  })

  it('lets capture only save to the inbox and close itself', () => {
    const { handlers, main, capture, api, from } = setup()
    handlers.capture(from(capture), 'an idea')
    expect(api.mock.calls).toEqual([['addInbox', 'an idea']])
    handlers.capture(from(capture), null)
    expect(capture.close).toHaveBeenCalled()
    expect(() => handlers.capture(from(main), 'x')).toThrow('capture window')
    expect(() => handlers.capture(from(capture, {}), 'x')).toThrow('capture window')
  })
})
