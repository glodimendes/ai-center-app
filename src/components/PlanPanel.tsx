import { useEffect, useRef, useState } from 'react'
import { ArrowUp, Check, Dices, Loader2, X } from 'lucide-react'
import type { PlanOption, PlanVariant, Wish } from '@shared/api'
import type { Block } from '@shared/types'
import { parseDate } from '@shared/time'
import { api } from '@/lib/api'
import { act, useStore } from '@/store/app'
import { newBlocks, type PlanScope } from '@/lib/calendar'
import { askerName, cx, inlineMd } from '@/lib/util'
import { Button } from './ui'

const VARIANTS: { key: PlanVariant; label: string }[] = [
  { key: 'balanced', label: 'My usual' },
  { key: 'deadlines', label: 'Deadlines first' },
  { key: 'deep', label: 'Deep work first' },
  { key: 'light', label: 'Light' }
]

interface Proposal {
  option: PlanOption
  /** Set when it came from the conversation: accepting also saves the wish. */
  wish?: Wish
}

interface Turn {
  said: string
  changes?: string[]
  summary?: string
}

interface Props {
  scope: PlanScope
  day: string
  setScope: (s: PlanScope) => void
  /** The blocks proposed for the scope, to draw on the calendar. */
  onPreview: (blocks: Block[]) => void
  onClose: () => void
}

/**
 * Planning on request: one click plans with your time distribution, or say how you want it. Nothing
 * is saved or written to the calendar before Accept.
 */
export function PlanPanel({ scope, day, setScope, onPreview, onClose }: Props) {
  const state = useStore((s) => s.state)!
  const manual = state.settings.planning !== 'auto'
  const [proposal, setProposal] = useState<Proposal | null>(null)
  const [turns, setTurns] = useState<Turn[]>([])
  const [text, setText] = useState('')
  const [busy, setBusy] = useState<'plan' | 'chat' | 'accept' | null>(null)
  const end = useRef<HTMLDivElement>(null)

  // Days named in the request set the scope.
  const only = proposal?.wish?.days
  const blocks = proposal ? newBlocks(proposal.option.plan.blocks, state.plan.blocks, scope, day, new Date(), only) : []
  const shown = blocks.map((b) => `${b.id}${b.start}${b.end}`).join()
  useEffect(() => {
    onPreview(blocks)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown])
  useEffect(() => () => onPreview([]), []) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' })
  }, [turns.length, busy, proposal])

  const propose = async (key: PlanVariant, seed?: number) => {
    setBusy('plan')
    const option = await act(api.planOption(key, seed))
    if (option) setProposal({ option })
    setBusy(null)
  }

  const say = async () => {
    const said = text.trim()
    if (!said || busy) return
    setText('')
    setBusy('chat')
    setTurns((t) => [...t, { said }])
    const r = await act(api.planWish(said, { said: turns.map((t) => t.said), wish: proposal?.wish }))
    if (r) {
      setProposal({ option: r.option, wish: r.wish })
      setTurns((t) => [...t.slice(0, -1), { said, summary: r.wish.summary, changes: r.changes }])
    } else {
      setTurns((t) => t.slice(0, -1))
      setText(said)
    }
    setBusy(null)
  }

  const accept = async () => {
    if (!proposal) return
    setBusy('accept')
    const call = proposal.wish ? api.applyWish(proposal.wish, manual ? blocks : undefined) : manual ? api.acceptBlocks(blocks) : api.applyPlanOption(proposal.option.key, proposal.option.seed)
    const ok = await act(call.then(() => true), manual ? 'Added to your calendar' : 'Re-planned')
    setBusy(null)
    if (ok) {
      setProposal(null)
      setTurns([])
    }
  }

  const minutes = blocks.reduce((sum, b) => sum + (new Date(b.end).getTime() - new Date(b.start).getTime()) / 60_000, 0)
  const m = proposal?.option.metrics

  return (
    <aside className="w-80 shrink-0 border-l border-line bg-panel-side flex flex-col min-h-0 @max-6xl:absolute @max-6xl:inset-y-0 @max-6xl:right-0 @max-6xl:z-30 @max-6xl:max-w-[92%] @max-6xl:shadow-pop">
      <div className="flex items-center gap-2 px-4 pt-3 pb-2">
        <h2 className="flex-1 text-[14px] font-semibold">Plan</h2>
        <select
          value={only ? 'named' : scope}
          onChange={(e) => {
            setScope(e.target.value as PlanScope)
            // A proposal for named days holds those days only: widening it means asking again.
            if (only) setProposal(null)
          }} className="h-7 rounded-md border border-line bg-bg text-[12px]" title="Which days get new blocks">
          {only && <option value="named">{only.map((d) => parseDate(d).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })).join(', ')}</option>}
          <option value="day">This day</option>
          <option value="week">This week</option>
          <option value="next">Next 7 days</option>
        </select>
        <Button kind="ghost" onClick={onClose} title="Close">
          <X size={14} />
        </Button>
      </div>
      <div className="px-4 pb-3 border-b border-line/60">
        <div className="flex flex-wrap gap-1">
          {VARIANTS.map((v) => (
            <button
              key={v.key}
              disabled={Boolean(busy)}
              onClick={() => void propose(v.key)}
              className={cx('px-2 h-6 rounded-full border text-[11.5px] disabled:opacity-40', proposal && !proposal.wish && proposal.option.key === v.key ? 'border-accent bg-accent-soft' : 'border-line text-muted hover:bg-hover')}
            >
              {v.label}
            </button>
          ))}
        </div>
        <p className="mt-1.5 text-[11px] text-faint">“My usual” follows your area hours, day rules and deadlines.</p>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto px-4 py-3 flex flex-col gap-3 text-[12.5px] select-text">
        {!turns.length && !proposal && !busy && <p className="text-faint">Pick a style above, or say how you want it: “plan my week, light Friday, thesis on Tuesday morning”.</p>}
        {turns.map((t, i) => (
          <div key={i} className="flex flex-col gap-1.5">
            <div className="self-end max-w-[90%] rounded-xl bg-accent-soft px-3 py-1.5">{t.said}</div>
            {t.changes && (
              <div>
                {t.summary && <div className="font-medium" dangerouslySetInnerHTML={{ __html: inlineMd(t.summary) }} />}
                <ul className="list-disc pl-4 text-muted">
                  {t.changes.map((c) => (
                    <li key={c} dangerouslySetInnerHTML={{ __html: inlineMd(c) }} />
                  ))}
                </ul>
              </div>
            )}
          </div>
        ))}
        {(busy === 'plan' || busy === 'chat') && (
          <div className="flex items-center gap-2 text-muted">
            <Loader2 size={13} className="animate-spin" /> {busy === 'chat' ? `Asking ${askerName(state.settings.askEngine)}…` : 'Planning…'}
          </div>
        )}
        {proposal && !busy && (
          <div className="rounded-lg border border-accent p-3">
            <div className="font-semibold">
              {manual ? `${blocks.length} new block${blocks.length === 1 ? '' : 's'} · ${Math.round(minutes / 6) / 10}h` : `${proposal.option.label}`}
            </div>
            <div className="text-[11.5px] text-muted">{manual ? 'Drawn dashed on the calendar.' : 'Accepting re-plans; Sync writes it.'}</div>
            {m && (
              <div className="mt-1.5 text-[11.5px] text-muted">
                Next 7 days: {Math.round(m.workHours * 10) / 10}h work, {Math.round(m.freeHours * 10) / 10}h free
                {m.atRisk > 0 && <span className="text-warn"> · {m.atRisk} deadline warning{m.atRisk > 1 ? 's' : ''}</span>}
                {m.unscheduled > 0 && <span className="text-warn"> · {m.unscheduled} task{m.unscheduled > 1 ? 's don’t' : ' doesn’t'} fit</span>}
              </div>
            )}
            <div className="flex flex-wrap gap-2 mt-2.5">
              <Button kind="primary" onClick={() => void accept()} disabled={manual && !blocks.length && !proposal.wish}>
                <Check size={13} /> Accept
              </Button>
              <Button onClick={() => setProposal(null)}>Discard</Button>
              {!proposal.wish && (
                <Button kind="ghost" onClick={() => void propose(proposal.option.key, Math.floor(Math.random() * 1_000_000))} title="Another arrangement, same style">
                  <Dices size={13} /> Shuffle
                </Button>
              )}
            </div>
          </div>
        )}
        <ActiveWishes />
        <div ref={end} />
      </div>

      <button type="button" onClick={() => window.dispatchEvent(new Event('open-chat'))} className="px-3 pt-2 border-t border-line/60 text-left text-[11px] text-faint hover:text-accent" title="Questions and calendar events go to the assistant chat">
        Question or calendar event? Ask assistant ⌘J
      </button>
      <form
        className="px-3 pt-2 pb-3 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          void say()
        }}
      >
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Plan your time blocks…" className="flex-1 min-w-0 h-8 px-2.5 rounded-md border border-line bg-bg text-[12.5px] outline-none focus:border-accent" />
        <button type="submit" disabled={!text.trim() || Boolean(busy)} className="w-8 h-8 shrink-0 grid place-items-center rounded-md bg-accent text-white disabled:opacity-40" title="Send">
          <ArrowUp size={14} />
        </button>
      </form>
    </aside>
  )
}

/** Wishes accepted earlier that still apply to coming dates. */
function ActiveWishes() {
  const s = useStore((st) => st.state)!
  const today = new Date().toISOString().slice(0, 10)
  const active = Object.entries(s.vault.weeks).flatMap(([week, w]) =>
    (w.overrides?.dayRules ?? [])
      .filter((r) => (r.dates ?? []).some((d) => d >= today))
      .map((r) => ({ id: r.id, when: (r.dates ?? []).join(', '), label: r.label, remove: () => api.removeWeekRule(week, r.id) }))
  )
  if (!active.length) return null
  return (
    <div className="mt-auto text-[11.5px]">
      <div className="text-faint mb-1">Active wishes</div>
      {active.map((a) => (
        <div key={a.id} className="flex items-center gap-2 min-w-0">
          <span className="text-muted shrink-0">{a.when}</span>
          <span className="flex-1 min-w-0 truncate" title={a.label}>
            {a.label}
          </span>
          <button onClick={() => void act(a.remove(), 'Wish removed')} className="text-faint hover:text-danger" title="Remove">
            <X size={12} />
          </button>
        </div>
      ))}
    </div>
  )
}
