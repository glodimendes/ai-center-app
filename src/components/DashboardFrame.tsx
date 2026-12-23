import { useEffect, useReducer, useRef, useState } from 'react'
import type { ProjectDashboard } from '@shared/dashboard'
import { DASHBOARD_PARTITION, type PageNews, type PageStop } from '@shared/dashboard-view'
import { useStore } from '@/store/app'
import { asking, dashboardMessage, loadLimit, pageDocument, pageRequest } from '@/lib/dashboardPage'
import { Button } from './ui'

declare global {
  interface Window {
    dashboardView: { load: (id: number, document: string) => Promise<void>; onPage: (cb: (news: PageNews) => void) => () => void }
  }
}

type PageView = HTMLElement & { getWebContentsId: () => number; executeJavaScript: (code: string) => Promise<unknown> }

/** Shows one version of a page: give it a new key when `html` changes. `onFail`: it was given up, and why. */
export function DashboardFrame({ project, html, readAt, onFail }: { project: ProjectDashboard; html: string; readAt: string; onFail: (why: PageStop) => void }) {
  const s = useStore((st) => st.state)!
  const view = useRef<PageView>(null)
  const [loaded, setLoaded] = useState(false)
  const [{ asked }, hear] = useReducer(asking, { asked: null, muted: false })
  const message = dashboardMessage(s, project, readAt)
  const text = JSON.stringify(message)
  const latest = useRef(message)
  latest.current = message

  useEffect(() => {
    const page = view.current!
    const failToLoad = () => onFail('load')
    const loadedInTime = loadLimit(failToLoad)
    let id: number | undefined
    const off = window.dashboardView.onPage((news) => {
      if (news.id !== id) return
      if ('stopped' in news) {
        loadedInTime()
        return onFail(news.stopped)
      }
      const request = pageRequest(news.said, latest.current.data.tasks.map((t) => t.id))
      if (request) hear(request)
    })
    const ready = () => {
      if (id !== undefined) return
      id = page.getWebContentsId()
      window.dashboardView.load(id, pageDocument(html)).then(() => {
        loadedInTime()
        setLoaded(true)
      }, failToLoad)
    }
    page.addEventListener('dom-ready', ready)
    return () => {
      loadedInTime()
      off()
      page.removeEventListener('dom-ready', ready)
    }
  }, [])

  useEffect(() => {
    // Into the page's own world: the page has no preload and no channel of the app's. `void` inside the code, so a
    // page that replaced postMessage can't hand a huge value back for the app to copy.
    if (loaded) void view.current?.executeJavaScript(`void window.postMessage(${text}, '*')`).catch(() => {})
  }, [loaded, text])

  // A page can ask without a click in it, so the app moves only after a click of its own.
  const open = () => {
    if (asked?.target === 'task') useStore.getState().openTask(asked.id)
    else {
      useStore.setState({ view: 'brief' })
      // Once Home is drawn.
      requestAnimationFrame(() => requestAnimationFrame(() => {
        document.getElementById('home-review')?.scrollIntoView({ block: 'start' })
      }))
    }
    hear('opened')
  }
  const title = asked?.target === 'task' ? message.data.tasks.find((t) => t.id === asked.id)?.title : undefined
  return (
    <>
      {asked && (
        <div role="alert" className="flex flex-wrap items-center gap-2 rounded-lg bg-panel border border-line px-4 py-2">
          <span className="min-w-0 flex-1 break-words">{asked.target === 'task' ? `This page asks to open the task “${title}”.` : 'This page asks to open what needs your review.'}</span>
          <Button kind="ghost" onClick={() => hear('dismiss')}>Dismiss</Button>
          <Button onClick={open}>Open</Button>
        </div>
      )}
      <webview ref={view as React.Ref<HTMLElement> as React.Ref<HTMLWebViewElement>} title={`${project.label} dashboard`} partition={DASHBOARD_PARTITION} src="about:blank" className="flex w-full h-[70vh] min-h-80 rounded-lg border border-line" />
    </>
  )
}
