import type { CalendarBundle } from '@shared/calendar-bundles'
import { weekStart } from '@shared/time'
import { taskInWords } from '@shared/tokens'
import { useEffect, useRef, useState } from 'react'
import { chatPrompt, type ChatDecision } from '@/lib/assistantChat'
import { api } from '@/lib/api'
import { eventKey } from '@/lib/plan'
import { Markdown } from '@/lib/markdown'
import { cx } from '@/lib/util'
import { useStore, type View } from '@/store/app'
import { Button } from './ui'
import { ProposedTask } from './Feed'
import { MailDrafts } from './MailDrafts'
import { CalendarBundles } from './CalendarBundles'

type Turn = { question: string; answer?: string; error?: string; note?: string; mailIds?: string[] }

const questions = ["What changed in my plan?", "What's left for today?", 'Find the note behind a task']

export function AssistantChat({ open, close, view, onBundles }: { open: boolean; close: () => void; view: View; onBundles: (bundles: CalendarBundle[]) => void }) {
  const [turns, setTurns] = useState<Turn[]>([])
  const [decisions, setDecisions] = useState<ChatDecision[]>([])
  const [question, setQuestion] = useState('')
  const [runId, setRunId] = useState<string>()
  const [busy, setBusy] = useState(false)
  const [useContext, setUseContext] = useState(true)
  const composer = useRef<HTMLTextAreaElement>(null)
  const log = useRef<HTMLDivElement>(null)
  const state = useStore((s) => s.state)!
  const { day, calMode, openDoc, openCalendar, selectBlock } = useStore()
  const run = state.chatRun?.id === runId ? state.chatRun : undefined
  const home = view === 'brief'
  const date = new Date(day + 'T12:00:00')
  const format = (value: Date) => value.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })
  const context = view === 'calendar'
    ? `Calendar · ${calMode === 'week' ? 'week of ' + format(weekStart(date)) : format(date)}`
    : home ? `Home · ${format(new Date())}` : view[0].toUpperCase() + view.slice(1)

  useEffect(() => {
    const record = (event: Event) => setDecisions((previous) => [...previous, (event as CustomEvent<ChatDecision>).detail])
    window.addEventListener('chat-decision', record)
    return () => window.removeEventListener('chat-decision', record)
  }, [])

  useEffect(() => {
    if (!run || run.status === 'running' || run.status === 'starting') return
    setTurns((previous) => previous.map((turn, index) => index === previous.length - 1
      ? { ...turn, answer: run.status === 'done' ? run.summary : undefined, error: run.status === 'done' ? (run.summary?.trim() ? undefined : 'The assistant returned no answer.') : run.reason ?? run.status, note: run.note, mailIds: run.calls.flatMap((call) => call.tool === 'mail_get' && call.allowed && call.detail ? [call.detail] : []) }
      : turn))
    setBusy(false)
    setRunId(undefined)
  }, [run])

  useEffect(() => {
    if (open) composer.current?.focus()
  }, [open])

  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight
  }, [turns, open])

  async function send(value: string) {
    const text = value.trim().slice(0, 4000)
    if (!text || busy) return
    setBusy(true)
    setQuestion('')
    setTurns((previous) => [...previous, { question: text }])
    try {
      setRunId(await api.askAssistant(chatPrompt(turns, text, useContext ? (view === 'calendar' ? `${context} (${day})` : context) : undefined)))
    } catch (error) {
      setTurns((previous) => previous.map((turn, index) => index === previous.length - 1 ? { ...turn, error: (error as Error).message } : turn))
      setBusy(false)
    }
  }

  if (!open) return null

  return <div className={cx(home ? 'absolute inset-0 z-20 flex items-end justify-center bg-black/15' : 'z-10 flex w-[min(420px,45vw)] shrink-0 border-l border-line')}
    onMouseDown={(event) => { if (event.target === event.currentTarget && home) close() }}>
    <section role="dialog" aria-label="Assistant chat" aria-modal={home || undefined}
      className={cx('flex min-h-0 w-full flex-col bg-panel text-sm', home && 'h-[80%] max-w-[720px] rounded-t-xl shadow-lg')}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !event.defaultPrevented && !document.querySelector('[data-modal]')) {
          event.stopPropagation()
          close()
        }
        if (home && event.key === 'Tab' && !document.querySelector('[data-modal]')) {
          const items = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled), textarea:not(:disabled), input:not(:disabled), select:not(:disabled), summary, a[href]'))
            .filter((item) => item.getClientRects().length)
          const end = event.shiftKey ? items[0] : items.at(-1)
          if (document.activeElement === end) {
            event.preventDefault()
            const next = event.shiftKey ? items.at(-1) : items[0]
            next?.focus()
          }
        }
      }}>
      <header className="flex items-center gap-2 border-b border-line p-3">
        <h2 className="flex-1 font-semibold">Ask your vault</h2>
        <Button kind="ghost" disabled={busy} onClick={() => { setTurns([]); setDecisions([]); setQuestion(''); composer.current?.focus() }}>New</Button>
        <button aria-label="Close chat" className="hit px-1" onClick={close}>×</button>
      </header>
      <div ref={log} aria-live="polite" className="flex-1 overflow-y-auto space-y-4 p-4">
        {turns.length === 0 && questions.map((text) => <div key={text}>
          <Button onClick={() => void send(text)}>{text}</Button>
        </div>)}
        {turns.map((turn, index) => <article key={index} className="space-y-2">
          <p className="ml-auto w-fit max-w-full whitespace-pre-wrap break-words rounded-lg bg-accent-soft px-3 py-2">{turn.question}</p>
          {turn.answer && <Markdown text={turn.answer} onOpenDoc={(path) => {
            const special = /^(task|event|mail):(.+)\.md$/.exec(path)
            if (!special) return openDoc(path)
            const [, kind, id] = special
            if (kind === 'task') {
              const task = state.vault.tasks.find((item) => item.id === id)
              if (task) openDoc(task.file)
            } else if (kind === 'event') {
              const event = state.events.find((item) => item.id === id)
              if (event) {
                openCalendar(event.start.slice(0, 10), 'day')
                selectBlock(eventKey(event))
              }
            } else if (state.gmail.account && /^[a-f0-9]+$/i.test(id) && turn.mailIds?.includes(id)) {
              window.open('https://mail.google.com/mail/u/' + encodeURIComponent(state.gmail.account) + '/#all/' + id, '_blank', 'noopener,noreferrer')
            }
          }} />}
          {turn.note && <p className="text-muted">{turn.note}</p>}
          {turn.error && <p className="text-danger" role="alert">{turn.error}</p>}
        </article>)}
        {busy && <div className="flex items-center gap-2 text-muted">
          Thinking…
          <Button disabled={!runId} onClick={() => { if (runId) void api.cancelAgent(runId) }}>Cancel</Button>
        </div>}
        {state.feed.proposals.filter((proposal) => proposal.source === 'Chat').map((proposal) => <ProposedTask key={proposal.id} proposal={proposal} />)}
        <MailDrafts chatOnly account={state.gmail.account} refresh={state.agents} />
        <CalendarBundles chatOnly refresh={state.agents} onPending={onBundles} />
        {decisions.map(({ title, outcome }, index) => <div key={index} className="rounded-md border border-line p-2">
          <p className="font-medium">{taskInWords(title, new Date())}</p>
          <p className="whitespace-pre-wrap text-muted">{outcome}</p>
        </div>)}
      </div>
      <form className="space-y-2 border-t border-line p-3" onSubmit={(event) => { event.preventDefault(); void send(question) }}>
        <button type="button" className={cx('rounded-full px-2 py-1 text-xs', useContext ? 'bg-sunken' : 'border border-dashed border-line text-muted')} onClick={() => setUseContext(!useContext)} title={useContext ? 'Remove context' : 'Send this with your question'}>
          {useContext ? `Context: ${context} ×` : `No context · add ${context}`}
        </button>
        <div className="flex items-end gap-2">
          <textarea ref={composer} className="w-full resize-none rounded-md border border-line bg-bg p-2" rows={2} aria-label="Ask about your plan or vault"
            placeholder="Ask about your plan or vault…" value={question} maxLength={4000} onChange={(event) => setQuestion(event.target.value)} />
          <button disabled={busy || !question.trim()} className="rounded-md bg-accent-btn px-3 py-2 text-white disabled:opacity-40">Send</button>
        </div>
        <p className="text-xs text-muted">Reads your plan and vault · can only propose</p>
      </form>
    </section>
  </div>
}
