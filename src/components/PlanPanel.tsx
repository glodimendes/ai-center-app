import { useEffect, useState } from 'react'
import { ArrowUp, Check, Dices, Loader2, X } from 'lucide-react'
import type { PlanOption, PlanVariant, Wish } from '@shared/api'
import type { Block } from '@shared/types'
import { addDays, isoDate, parseDate } from '@shared/time'
import { api } from '@/lib/api'
import { act, useStore } from '@/store/app'
import { newBlocks, planChanges, scopeDays, type PlanChanges, type PlanScope } from '@/lib/calendar'
import { areaHues, areaVars } from '@/lib/areaColor'
import { askerName, cx, inlineMd, plainTitle } from '@/lib/util'
import { Button } from './ui'

const VARIANTS: { key: PlanVariant; label: string }[] = [
  { key: 'balanced', label: 'My usual' },
  { key: 'deadlines', label: 'Deadlines first' },
  { key: 'deep', label: 'Deep work first' },
  { key: 'light', label: 'Light' }
]

/** What the calendar draws for the preview on screen. */
export interface PlanPreview {
  /** The dates it is about. */
  days: string[]
  blocks: Block[]
  /** Current blocks that would go or move, by id. */
  leaving: Record<string, string>
}

interface Proposal {
  option: PlanOption
  /** Set when it came from an instruction: accepting also saves the wish. */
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
  onPreview: (preview: PlanPreview | null) => void
  onClose: () => void
}

const shortDay = (d: string) => parseDate(d).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })

function rangeLabel(days: string[]) {
  if (!days.length) return 'No days left'
  const last = days[days.length - 1]
  if (days.length > 1 && isoDate(addDays(parseDate(days[0]), days.length - 1)) === last) return `${shortDay(days[0])} – ${shortDay(last)}`
  return days.map(shortDay).join(', ')
}

/**
 * Planning the dates shown: a preview from your time distribution first, then optionally said how you
 * want it. Nothing is saved or written to the calendar before Accept.
 */
export function PlanPanel({ scope, day, setScope, onPreview, onClose }: Props) {
  const state = useStore((s) => s.state)!
  const manual = state.settings.planning !== 'auto'
  const [proposal, setProposal] = useState<Proposal | null>(null)
  const [turns, setTurns] = useState<Turn[]>([])
  const [text, setText] = useState('')
  const [busy, setBusy] = useState<'plan' | 'chat' | 'accept' | null>(null)
  const [failed, setFailed] = useState<{ message: string; retry: () => void } | null>(null)
  /** Accept found the plan had changed: the preview on screen is the new one. */
  const [outdated, setOutdated] = useState(false)

  const now = new Date()
  const today = isoDate(now)
  // Days named in the request set the scope.
  const only = proposal?.wish?.days
  // Auto planning re-plans every coming day; manual planning only adds, to the chosen days.
  const lastPlanned = [...state.plan.blocks, ...(proposal?.option.plan.blocks ?? [])].reduce((max, b) => (b.start.slice(0, 10) > max ? b.start.slice(0, 10) : max), today)
  const coming: string[] = []
  for (let d = today; d <= lastPlanned; d = isoDate(addDays(parseDate(d), 1))) coming.push(d)
  const range = only ?? (manual ? scopeDays(scope, day, now).filter((d) => d >= today) : coming)

  const changes: PlanChanges = !proposal
    ? { add: [], move: [], remove: [] }
    : manual
      ? { add: newBlocks(proposal.option.plan.blocks, state.plan.blocks, scope, day, now, only), move: [], remove: [] }
      : planChanges(proposal.option.plan.blocks, state.plan.blocks, only ?? null, now)
  const count = changes.add.length + changes.move.length + changes.remove.length
  const drawn = [...changes.add, ...changes.move.map((m) => m.to)]
  const leaving = Object.fromEntries([
    ...changes.remove.map((b) => [b.id, b.kind === 'container' ? 'Changes' : 'Removes']),
    ...changes.move.map((m) => [m.from.id, m.from.kind !== 'container' && m.from.start !== m.to.start ? 'Moves' : 'Changes'])
  ])

  const shown = JSON.stringify([range, drawn.map((b) => [b.id, b.start, b.end]), leaving])
  useEffect(() => {
    onPreview({ days: range, blocks: drawn, leaving })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown])
  useEffect(() => () => onPreview(null), []) // eslint-disable-line react-hooks/exhaustive-deps

  const propose = async (key: PlanVariant, seed?: number) => {
    setBusy('plan')
    setFailed(null)
    setOutdated(false)
    try {
      setProposal({ option: await api.planOption(key, seed) })
    } catch (error) {
      setFailed({ message: (error as Error).message, retry: () => void propose(key, seed) })
    }
    setBusy(null)
  }
  // Opening the panel is asking for the preview.
  useEffect(() => void propose('balanced'), []) // eslint-disable-line react-hooks/exhaustive-deps

  const say = async (said: string) => {
    if (!said || busy) return
    setText('')
    setFailed(null)
    setOutdated(false)
    setBusy('chat')
    try {
      const r = await api.planWish(said, { said: turns.map((t) => t.said), wish: proposal?.wish })
      setProposal({ option: r.option, wish: r.wish })
      setTurns((t) => [...t, { said, summary: r.wish.summary, changes: r.changes }])
    } catch (error) {
      setText(said)
      setFailed({ message: (error as Error).message, retry: () => void say(said) })
    }
    setBusy(null)
  }

  const discard = () => {
    setProposal(null)
    setTurns([])
    setFailed(null)
    setOutdated(false)
  }

  const accept = async () => {
    if (!proposal) return
    setBusy('accept')
    const { wish, option } = proposal
    const add = manual ? drawn : []
    const call: Promise<Proposal | undefined> = wish
      ? api.applyWish(wish, add, option.plan.blocks)
      : api.applyPlanOption(option.key, option.seed, option.plan.blocks, add).then((fresh) => fresh && { option: fresh })
    const out = await act(call.then((fresh) => ({ fresh })))
    setBusy(null)
    if (!out) return
    if (out.fresh) {
      setProposal(out.fresh)
      setOutdated(true)
    } else {
      useStore.getState().toast(manual ? 'Added to your calendar' : 'Re-planned')
      discard()
    }
  }

  const generating = busy === 'plan' || busy === 'chat'
  const status = generating ? 'generating' : failed ? 'failed' : proposal ? (count || proposal.wish ? 'ready' : 'nothing to change') : 'empty'
  const warnings = proposal?.option.metrics
  const last = turns[turns.length - 1]

  return (
    <aside aria-label="Plan preview" className="w-[340px] shrink-0 border-l border-line bg-panel-side flex flex-col min-h-0 @max-6xl:absolute @max-6xl:inset-y-0 @max-6xl:right-0 @max-6xl:z-30 @max-6xl:max-w-[92%] @max-6xl:shadow-pop">
      <div className="px-4 pt-3 pb-3 border-b border-line/60 bg-bg">
        <div className="flex items-center gap-2">
          <h2 className="flex-1 text-[11.5px] text-faint" aria-live="polite">Plan preview · {status}</h2>
          <Button kind="ghost" onClick={onClose} title="Close">
            <X size={14} />
          </Button>
        </div>
        <div className="text-[17px] font-semibold leading-tight">{rangeLabel(range)}</div>
        <p className="mt-1 text-[12px] text-muted">
          {only ? 'Changes only these days. Other days keep their blocks.' : manual ? 'Adds blocks on these days. Nothing is moved or removed.' : 'Re-plans every coming day. Sync writes it to your calendar.'}
        </p>
        {(manual || only) && (
          <select
            value={only ? 'named' : scope}
            onChange={(e) => {
              setScope(e.target.value as PlanScope)
              // A proposal for named days holds those days only: widening it means previewing again.
              if (only) discard()
            }} className="mt-2 h-7 rounded-md border border-line bg-bg text-[12px]" aria-label="Which days get new blocks">
            {only && <option value="named">Days you named</option>}
            <option value="day">This day</option>
            <option value="week">This week</option>
            <option value="next">Next 7 days</option>
          </select>
        )}
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto px-4 py-3 flex flex-col gap-3 text-[12.5px] select-text">
        {generating && (
          <div className="flex items-center gap-2 text-muted" role="status">
            <Loader2 size={13} className="animate-spin" /> {busy === 'chat' ? `Asking ${askerName(state.settings.askEngine)}…` : 'Planning…'}
          </div>
        )}
        {!generating && failed && (
          <div className="rounded-lg border border-danger p-3" role="alert">
            <div className="font-semibold text-danger">The preview failed</div>
            <p className="mt-1 break-words">{failed.message}</p>
            <div className="mt-2">
              <Button onClick={failed.retry}>Retry</Button>
            </div>
          </div>
        )}
        {!generating && !failed && !proposal && (
          <div className="flex flex-col items-start gap-2">
            <p className="text-muted">No preview. See what planning these days would change.</p>
            <Button kind="primary" disabled={!range.length || Boolean(busy)} onClick={() => void propose('balanced')}>
              Preview plan
            </Button>
          </div>
        )}
        {!generating && proposal && (
          <>
            {outdated && (
              <p className="rounded-lg border border-warn p-3 text-warn" role="alert">
                The plan changed since your preview, so nothing was applied. Check this new one, then accept it.
              </p>
            )}
            {last?.changes && (
              <div>
                {last.summary && <div className="font-medium" dangerouslySetInnerHTML={{ __html: inlineMd(last.summary) }} />}
                <ul className="list-disc pl-4 text-muted">
                  {last.changes.map((c) => (
                    <li key={c} dangerouslySetInnerHTML={{ __html: inlineMd(c) }} />
                  ))}
                </ul>
              </div>
            )}
            {!count && <p className="text-muted">{range.length ? 'Nothing to add, move or remove on these days.' : 'These days are over: pick others.'}</p>}
            <ChangeList sign="+" title="Add" items={changes.add.map((b) => ({ block: b }))} />
            <ChangeList sign="→" title="Change" items={changes.move.map((m) => ({ block: m.to, from: m.from }))} />
            <ChangeList sign="−" title="Remove" items={changes.remove.map((b) => ({ block: b }))} />
            {warnings && (warnings.atRisk > 0 || warnings.unscheduled > 0) && (
              <p className="text-[11.5px] text-warn">
                {[warnings.atRisk > 0 && `${warnings.atRisk} deadline warning${warnings.atRisk > 1 ? 's' : ''}`, warnings.unscheduled > 0 && `${warnings.unscheduled} task${warnings.unscheduled > 1 ? 's don’t' : ' doesn’t'} fit`].filter(Boolean).join(' · ')}
              </p>
            )}
          </>
        )}

        {!generating && (proposal || failed) && (
          <details className="border-t border-line/60 pt-2">
            <summary className="cursor-pointer text-[12px] text-accent">Adjust this preview</summary>
            <div className="mt-2 flex flex-wrap gap-1">
              {VARIANTS.map((v) => (
                <button
                  key={v.key}
                  disabled={Boolean(busy)}
                  onClick={() => {
                    setTurns([])
                    void propose(v.key)
                  }}
                  aria-pressed={Boolean(proposal && !proposal.wish && proposal.option.key === v.key)}
                  className={cx('px-2 h-6 rounded-full border text-[11.5px] disabled:opacity-40', proposal && !proposal.wish && proposal.option.key === v.key ? 'border-accent bg-accent-soft' : 'border-line text-muted hover:bg-hover')}
                >
                  {v.label}
                </button>
              ))}
              {proposal && !proposal.wish && (
                <Button kind="ghost" disabled={Boolean(busy)} onClick={() => void propose(proposal.option.key, Math.floor(Math.random() * 1_000_000))} title="Another arrangement, same style">
                  <Dices size={13} /> Shuffle
                </Button>
              )}
            </div>
            {turns.length > 0 && (
              <ul className="mt-2 text-[11.5px] text-muted">
                {turns.map((t, i) => (
                  <li key={i}>You said: {t.said}</li>
                ))}
              </ul>
            )}
            <form
              className="mt-2 flex gap-2"
              onSubmit={(e) => {
                e.preventDefault()
                void say(text.trim())
              }}
            >
              <input value={text} onChange={(e) => setText(e.target.value)} aria-label="How to change this preview" placeholder="Keep Friday afternoon light…" className="flex-1 min-w-0 h-8 px-2.5 rounded-md border border-line bg-bg text-[12.5px] outline-none focus:border-accent" />
              <button type="submit" disabled={!text.trim() || Boolean(busy)} className="w-8 h-8 shrink-0 grid place-items-center rounded-md bg-accent-btn text-white disabled:opacity-40" title="Send">
                <ArrowUp size={14} />
              </button>
            </form>
            <button type="button" onClick={() => window.dispatchEvent(new Event('open-chat'))} className="mt-1.5 text-left text-[11px] text-faint hover:text-accent">
              About these dates only · questions across the vault: Ask ⌘J
            </button>
          </details>
        )}
        <ActiveWishes />
      </div>

      {proposal && !generating && (
        <div className="px-4 py-3 border-t border-line/60 flex flex-col gap-2">
          <p className="text-[11.5px] text-muted">{manual ? 'Nothing is written to your calendar until you accept.' : 'Nothing changes until you accept.'}</p>
          <div className="flex justify-end gap-2">
            <Button kind="ghost" disabled={Boolean(busy)} onClick={discard}>Discard</Button>
            <Button kind="primary" onClick={() => void accept()} disabled={Boolean(busy) || (manual && !count && !proposal.wish)}>
              <Check size={13} /> {count ? `Accept ${count} change${count === 1 ? '' : 's'}` : 'Accept'}
            </Button>
          </div>
        </div>
      )}
    </aside>
  )
}

/** One kind of change, one row per block: what, when (and from when, for a move). */
function ChangeList({ sign, title, items }: { sign: string; title: string; items: { block: Block; from?: Block }[] }) {
  const state = useStore((s) => s.state)!
  if (!items.length) return null
  const hues = areaHues(state.vault.preferences.categories)
  const tasks = new Map(state.vault.tasks.map((t) => [t.id, plainTitle(t)]))
  const at = (b: Block) => `${shortDay(b.start.slice(0, 10))} ${b.start.slice(11, 16)}–${b.end.slice(11, 16)}`
  const minutes = (b: Block, id: string) => b.chunks.reduce((sum, c) => sum + (c.taskId === id ? c.minutes : 0), 0)
  return (
    <section>
      <h3 className="mb-1 text-[12px] font-semibold text-muted">
        <span aria-hidden>{sign}</span> {title} {items.length}
      </h3>
      <ul className="rounded-lg border border-line/60 bg-panel divide-y divide-line/60">
        {items.map(({ block, from }) => {
          const names = block.chunks.filter((c) => c.minutes > 0).map((c) => tasks.get(c.taskId)).filter(Boolean)
          // What a change alters besides its times.
          const also = from
            ? [
                from.calendarName !== block.calendarName && `Calendar ${from.calendarName || 'none'} → ${block.calendarName || 'none'}`,
                ...block.chunks.filter((c) => c.minutes > 0 && minutes(from, c.taskId) !== c.minutes).map((c) => `${tasks.get(c.taskId) ?? 'Task'}: ${minutes(from, c.taskId)} → ${c.minutes} min`)
              ].filter(Boolean)
            : []
          return (
            <li key={`${block.id}${block.start}`} className="flex gap-2 px-3 py-1.5">
              <span className="mt-1.5 size-1.5 shrink-0 rounded-full" style={{ background: areaVars(hues.get(block.category))['--a'] }} />
              <span className="flex-1 min-w-0 break-words">
                <span className="block">{names.length ? names.join(' · ') : block.title}</span>
                <span className="block text-[11.5px] text-muted">
                  {from ? `${at(from)} → ` : ''}{at(block)}{names.length ? ` · ${block.title}` : ''}
                </span>
                {also.map((line) => <span key={String(line)} className="block text-[11.5px] text-muted">{line}</span>)}
              </span>
            </li>
          )
        })}
      </ul>
    </section>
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
          <button onClick={() => void act(a.remove(), 'Wish removed')} className="hit text-faint hover:text-danger" title="Remove">
            <X size={12} />
          </button>
        </div>
      ))}
    </div>
  )
}
