import { useEffect, useRef, useState } from 'react'
import type { ProjectDashboard } from '@shared/dashboard'
import { DASHBOARD_PARTITION } from '@shared/dashboard-view'
import { useStore } from '@/store/app'
import { dashboardMessage, pageDocument, pageRequest, type PageRequest } from '@/lib/dashboardPage'
import { Button } from './ui'

declare global {
  interface Window {
    dashboardView: { load: (id: number, document: string) => Promise<void> }
  }
}

type PageView = HTMLElement & { getWebContentsId: () => number; executeJavaScript: (code: string) => Promise<unknown> }

const LOAD_LIMIT_MS = 5000

/** Shows one version of a page: give it a new key when `html` changes. `onFail`: it didn't load, or stopped. */
export function DashboardFrame({ project, html, readAt, onFail }: { project: ProjectDashboard; html: string; readAt: string; onFail: () => void }) {
  const s = useStore((st) => st.state)!
  const view = useRef<PageView>(null)
  const [loaded, setLoaded] = useState(false)
  const [asked, setAsked] = useState<PageRequest | null>(null)
  const message = dashboardMessage(s, project, readAt)
  const text = JSON.stringify(message)
  const latest = useRef(message)
  latest.current = message

  useEffect(() => {
    const page = view.current!
    const timer = setTimeout(onFail, LOAD_LIMIT_MS)
    let started = false
    const ready = () => {
      if (started) return
      started = true
      window.dashboardView.load(page.getWebContentsId(), pageDocument(html)).then(() => {
        clearTimeout(timer)
        setLoaded(true)
      }, onFail)
    }
    const said = (e: Event) => {
      const request = pageRequest((e as Event & { message: string }).message, latest.current.data.tasks.map((t) => t.id))
      if (request) setAsked(request)
    }
    page.addEventListener('dom-ready', ready)
    page.addEventListener('console-message', said)
    page.addEventListener('render-process-gone', onFail)
    return () => {
      clearTimeout(timer)
      page.removeEventListener('dom-ready', ready)
      page.removeEventListener('console-message', said)
      page.removeEventListener('render-process-gone', onFail)
    }
  }, [])

  useEffect(() => {
    // Into the page's own world: the page has no preload and no channel of the app's.
    if (loaded) void view.current?.executeJavaScript(`window.postMessage(${text}, '*')`).catch(() => {})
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
    setAsked(null)
  }
  const title = asked?.target === 'task' ? message.data.tasks.find((t) => t.id === asked.id)?.title : undefined
  return (
    <>
      {asked && (
        <div role="alert" className="flex flex-wrap items-center gap-2 rounded-lg bg-panel border border-line px-4 py-2">
          <span className="min-w-0 flex-1 break-words">{asked.target === 'task' ? `This page asks to open the task “${title}”.` : 'This page asks to open what needs your review.'}</span>
          <Button kind="ghost" onClick={() => setAsked(null)}>Dismiss</Button>
          <Button onClick={open}>Open</Button>
        </div>
      )}
      <webview ref={view as React.Ref<HTMLElement> as React.Ref<HTMLWebViewElement>} title={`${project.label} dashboard`} partition={DASHBOARD_PARTITION} src="about:blank" className="flex w-full h-[70vh] min-h-80 rounded-lg border border-line" />
    </>
  )
}
