import { useEffect, useState } from 'react'
import type { BundleResult, CalendarBundle } from '@shared/calendar-bundles'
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

export function CalendarBundles({ refresh }: { refresh: unknown }) {
  const [pending, setPending] = useState<CalendarBundle[]>([])
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const reload = () => window.calendarBundles.list().then(setPending).catch((error: Error) => setNotice(error.message))
  useEffect(() => { void reload() }, [refresh])

  const decide = async (bundle: CalendarBundle, accept: boolean) => {
    setBusy(true)
    try {
      if (accept) {
        const result = await window.calendarBundles.accept(bundle)
        const confirmed = bundle.changes.slice(0, result.applied).map(({ change, calendar, before }, index) =>
          `${index + 1}. ${change.action} ${change.action === 'create' ? change.title : before?.title} · ${calendar}`
        )
        setNotice([`${result.applied} of ${bundle.changes.length} changes confirmed.`, ...confirmed, result.error].filter(Boolean).join('\n'))
      } else {
        await window.calendarBundles.reject(bundle.id)
        setNotice('Calendar bundle rejected.')
      }
    } catch (error) {
      setNotice((error as Error).message)
    } finally {
      await reload()
      setBusy(false)
    }
  }

  if (!pending.length && !notice) return null
  return (
    <section className="space-y-3">
      <h3 className="font-semibold">Calendar proposals</h3>
      {pending.map((bundle) => (
        <div key={bundle.id} className="rounded-lg border border-line bg-raised p-3 space-y-2">
          <ol className="list-decimal pl-5 space-y-2">
            {bundle.changes.map(({ change, calendar, before }, index) => (
              <li key={index}>
                <div className="capitalize">{change.action} · {change.action === 'create' ? change.title : before?.title}</div>
                <div className="text-muted">{calendar}</div>
                {before && <div title={`${before.start} → ${before.end}`}>Current · {when(before.start)} → {when(before.end)}</div>}
                {change.action !== 'delete' && <div title={`${change.start} → ${change.end}`}>Proposed · {when(change.start)} → {when(change.end)}</div>}
              </li>
            ))}
          </ol>
          <div className="flex gap-2">
            <Button kind="primary" disabled={busy} onClick={() => void decide(bundle, true)}>Accept all</Button>
            <Button disabled={busy} onClick={() => void decide(bundle, false)}>Reject all</Button>
          </div>
        </div>
      ))}
      {notice && <p role="status" className="whitespace-pre-line">{notice}</p>}
    </section>
  )
}
