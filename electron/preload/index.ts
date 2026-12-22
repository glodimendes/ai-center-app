import { contextBridge, ipcRenderer } from 'electron'
import type { Api, AppState } from '@shared/api'
import type { PageNews } from '@shared/dashboard-view'

// Strip Electron's "Error invoking remote method 'api': Error: " prefix.
const plain = (err: unknown) => String((err as Error).message).replace(/^Error invoking remote method '[^']+': (\w*Error: )?/, '')

const api = new Proxy({} as Api, {
  get: (_t, method: string) => async (...args: unknown[]) => {
    try {
      return await ipcRenderer.invoke('api', method, ...args)
    } catch (err) {
      throw new Error(plain(err))
    }
  }
})

contextBridge.exposeInMainWorld('api', {
  call: (method: keyof Api, ...args: unknown[]) => (api[method] as (...a: unknown[]) => Promise<unknown>)(...args),
  onState: (cb: (s: AppState) => void) => {
    const listener = (_e: unknown, s: AppState) => cb(s)
    ipcRenderer.on('state', listener)
    return () => ipcRenderer.removeListener('state', listener)
  },
  onProgress: (cb: (line: string) => void) => {
    const listener = (_e: unknown, line: string) => cb(line)
    ipcRenderer.on('context-progress', listener)
    return () => ipcRenderer.removeListener('context-progress', listener)
  }
})

contextBridge.exposeInMainWorld('quickCapture', {
  add: (text: string) => ipcRenderer.invoke('capture', text).catch((err) => {
    throw new Error(plain(err))
  }),
  close: () => ipcRenderer.invoke('capture', null)
})

contextBridge.exposeInMainWorld('dashboardView', {
  load: (id: number, document: string) => ipcRenderer.invoke('dashboard-load', id, document),
  onPage: (cb: (news: PageNews) => void) => {
    const listener = (_e: unknown, news: PageNews) => cb(news)
    ipcRenderer.on('dashboard-page', listener)
    return () => ipcRenderer.removeListener('dashboard-page', listener)
  }
})

contextBridge.exposeInMainWorld('mailDrafts', {
  list: () => ipcRenderer.invoke('mail-review', null),
  discard: (id: string) => ipcRenderer.invoke('mail-discard', id),
  review: (request: unknown) => ipcRenderer.invoke('mail-review', request),
  confirm: (approval: unknown) => {
    if (!navigator.userActivation.isActive) throw new Error('Confirm the Gmail action in the app window.')
    return ipcRenderer.invoke('mail-confirm', approval)
  }
})

contextBridge.exposeInMainWorld('calendarBundles', {
  list: () => ipcRenderer.invoke('calendar-bundles', null),
  reject: (id: string) => ipcRenderer.invoke('calendar-bundles', { reject: id }),
  accept: (bundle: unknown) => {
    if (!navigator.userActivation.isActive) throw new Error('Accept the bundle in the app window.')
    return ipcRenderer.invoke('calendar-bundles', { accept: bundle })
  }
})
