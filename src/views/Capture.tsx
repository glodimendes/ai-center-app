import { useState } from 'react'
import { Inbox } from 'lucide-react'

declare global {
  interface Window {
    quickCapture: { add: (text: string) => Promise<void>; close: () => Promise<void> }
  }
}

/** Frameless quick-capture window (⌘⇧Space): Enter saves to the inbox, Esc closes. */
export function Capture() {
  const [text, setText] = useState('')
  const [saved, setSaved] = useState('')
  const [error, setError] = useState('')
  return (
    <div className="h-full p-3">
      <div className="h-full rounded-xl bg-raised border border-line shadow-pop flex items-center gap-3 px-4">
        <Inbox size={18} className="text-accent shrink-0" />
        <input
          autoFocus
          value={text}
          onChange={(e) => (setText(e.target.value), setError(''))}
          onKeyDown={async (e) => {
            if (e.key === 'Escape') void window.quickCapture.close()
            if (e.key === 'Enter' && text.trim()) {
              try {
                await window.quickCapture.add(text.trim())
                setSaved('Saved')
                setTimeout(() => window.quickCapture.close(), 350)
              } catch (err) {
                setError((err as Error).message)
              }
            }
          }}
          placeholder="Capture to inbox…"
          className="flex-1 bg-transparent outline-none text-[17px] placeholder:text-faint"
        />
        {saved && <span className="text-ok text-[12px]">{saved}</span>}
        {error && <span className="text-danger text-[11.5px] max-w-[45%] truncate" title={error}>{error}</span>}
      </div>
    </div>
  )
}
