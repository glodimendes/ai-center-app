import { useEffect, useRef, useState } from 'react'
import type { ProjectDashboard } from '@shared/dashboard'
import { useStore } from '@/store/app'
import { PAGE_SANDBOX, dashboardMessage, pageDocument, pageRequest, type PageRequest } from '@/lib/dashboardPage'
import { Button } from './ui'

export function DashboardFrame({ project, html, readAt }: { project: ProjectDashboard; html: string; readAt: string }) {
  const s = useStore((st) => st.state)!
  const frame = useRef<HTMLIFrameElement>(null)
  // Counts loads, so a page that reloads itself gets its data again.
  const [loads, setLoads] = useState(0)
  const [asked, setAsked] = useState<PageRequest | null>(null)
  const message = dashboardMessage(s, project, readAt)
  const text = JSON.stringify(message)
  const latest = useRef(message)
  latest.current = message

  useEffect(() => {
    // '*': a sandboxed frame has no origin to name. Only this frame gets it.
    if (loads) frame.current?.contentWindow?.postMessage(latest.current, '*')
  }, [loads, text])

  useEffect(() => {
    const listen = (e: MessageEvent) => {
      const request = pageRequest(e, frame.current?.contentWindow, latest.current.data.tasks.map((t) => t.id))
      if (request) setAsked(request)
    }
    window.addEventListener('message', listen)
    return () => window.removeEventListener('message', listen)
  }, [])

  // A page can ask without a click in it, so the app moves only after a click of its own.
  const open = () => {
    if (asked?.target === 'task') useStore.getState().openTask(asked.id)
    else useStore.setState({ view: 'brief' })
    setAsked(null)
  }
  const title = asked?.target === 'task' ? message.data.tasks.find((t) => t.id === asked.id)?.title : undefined
  return (
    <>
      {asked && (
        <div role="alert" className="flex flex-wrap items-center gap-2 rounded-lg bg-panel border border-line px-4 py-2">
          <span className="min-w-0 flex-1 break-words">{asked.target === 'task' ? `This page asks to open the task “${title}”.` : 'This page asks to open Home.'}</span>
          <Button kind="ghost" onClick={() => setAsked(null)}>Dismiss</Button>
          <Button onClick={open}>Open</Button>
        </div>
      )}
      <iframe ref={frame} title={`${project.label} dashboard`} sandbox={PAGE_SANDBOX} srcDoc={pageDocument(html)} onLoad={() => setLoads((n) => n + 1)} className="block w-full h-[70vh] min-h-80 rounded-lg border border-line" />
    </>
  )
}
