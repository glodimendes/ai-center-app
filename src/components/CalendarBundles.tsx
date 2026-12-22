import { reportChatDecision } from '@/lib/assistantChat'
import { useEffect, useState } from 'react'
import type { BundleResult, CalendarBundle } from '@shared/calendar-bundles'
import { HomeRow, reviewTime } from './HomeRow'
import { Button } from './ui'

declare global {
  interface Window {
    calendarBundles: {
      list(): Promise<CalendarBundle[]>
      reject(id: string): Promise<void>
      accept(bundle: CalendarBundle): Promise<BundleResult>
    }
  }
}

// The review shows local wall time; the exact stored value stays in the tooltip.
const when = (iso: string) => /^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso
  : new Date(iso).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

export function CalendarBundles({ refresh, onCount, chatOnly, onPending }: { refresh: unknown; onCount?: (count: number) => void; chatOnly?: boolean; onPending?: (bundles: CalendarBundle[]) => void }) {
  const [pending, setPending] = useState<CalendarBundle[]>([])
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [selection, setSelection] = useState<Record<string, number[]>>({})
  const reload = () => window.calendarBundles.list().then(setPending).catch((error: Error) => setNotice(error.message))
  useEffect(() => {
    const refreshProposals = () => { void reload() }
    window.addEventListener('review-proposals-changed', refreshProposals)
    return () => window.removeEventListener('review-proposals-changed', refreshProposals)
  }, [])
  useEffect(() => { void reload() }, [refresh])

  useEffect(() => { onCount?.(pending.length) }, [pending, onCount])

  useEffect(() => {
    onPending?.(pending.filter((bundle) => bundle.source === 'Chat'))
  }, [pending, onPending])

  const decide = async (bundle: CalendarBundle, accept: boolean) => {
    setBusy(true)
    try {
      if (accept) {
        const result = await window.calendarBundles.accept(bundle)
        const confirmed = bundle.changes.slice(0, result.applied).map(({ change, calendar, before }, index) =>
          `${index + 1}. ${change.action} ${change.action === 'create' ? change.title : before?.title} · ${calendar}`
        )
        const outcome = [`${result.applied} of ${bundle.changes.length} changes confirmed.`, ...confirmed, result.error].filter(Boolean).join('\n')
        setNotice(outcome)
        reportChatDecision(bundle.source, 'Calendar bundle', outcome)
      } else {
        await window.calendarBundles.reject(bundle.id)
        setNotice('Calendar bundle rejected.')
        reportChatDecision(bundle.source, 'Calendar bundle', 'Rejected.')
      }
    } catch (error) {
      setNotice((error as Error).message)
    } finally {
      window.dispatchEvent(new Event('review-proposals-changed'))
      setBusy(false)
    }
  }

  if (!pending.length && !notice) return null
  return (
    <>
      {pending.filter((item) => !chatOnly || item.source === 'Chat').map((bundle) => (
        <HomeRow key={bundle.id} kind="Calendar" title={bundle.changes.map(({ change, before }) => change.action === 'create' ? change.title : before?.title).filter(Boolean).join(' · ')}
          meta={[bundle.source ?? 'Assistant', `${bundle.changes.length} ${bundle.changes.length === 1 ? 'change' : 'changes'}`, bundle.createdAt && reviewTime(bundle.createdAt)].filter(Boolean).join(' · ')} action="Review changes" initialOpen={chatOnly}>
          {chatOnly && <p className="text-muted">Nothing happens until you click</p>}
          <ol className="list-decimal pl-5 space-y-2">
            {bundle.changes.map(({ change, calendar, before }, index) => (
              <li key={index}>
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={(selection[bundle.id] ?? bundle.changes.map((_, i) => i)).includes(index)} disabled={busy}
                    onChange={(event) => setSelection((current) => {
                      const selected = current[bundle.id] ?? bundle.changes.map((_, i) => i)
                      return { ...current, [bundle.id]: event.target.checked ? [...selected, index].sort((a, b) => a - b) : selected.filter((i) => i !== index) }
                    })} />
                  <span>Include this change</span>
                </label>
                <div className="capitalize">{change.action} · {change.action === 'create' ? change.title : before?.title}</div>
                <div className="text-muted">{calendar}</div>
                {before && <div title={`${before.start} → ${before.end}`}>Current · {when(before.start)} → {when(before.end)}</div>}
                {change.action !== 'delete' && <div title={`${change.start} → ${change.end}`}>Proposed · {when(change.start)} → {when(change.end)}</div>}
              </li>
            ))}
          </ol>
          <div className="flex gap-2">
            <Button kind="primary" disabled={busy || (selection[bundle.id]?.length === 0)} onClick={() => void decide({ ...bundle, changes: bundle.changes.filter((_, index) => (selection[bundle.id] ?? bundle.changes.map((_, i) => i)).includes(index)) }, true)}>
              {selection[bundle.id] && selection[bundle.id].length < bundle.changes.length ? 'Accept selected and reject the rest' : 'Accept all'}
            </Button>
            <Button disabled={busy} onClick={() => void decide(bundle, false)}>Reject all</Button>
          </div>
        </HomeRow>
      ))}
      {notice && <p role="status" className="whitespace-pre-line">{notice}</p>}
    </>
  )
}
