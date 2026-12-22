import { HomeRow, reviewTime } from '@/components/HomeRow'
import type { homeRuns } from '@/lib/homeReview'

type Runs = NonNullable<ReturnType<typeof homeRuns>>

// Read-only: no links, no buttons that reach the harness. Titles are plain text, never Markdown.
const asOf = (runs: Runs) => runs.asOf ? `${runs.stale ? 'Stale, as of' : 'As of'} ${reviewTime(runs.asOf)}` : undefined

export function WaitingRuns({ runs }: { runs: Runs }) {
  return <>{runs.waiting.map((row) => <HomeRow key={row.key} kind="Agent" title={row.run} action="Show"
    meta={[row.state, asOf(runs)].filter(Boolean).join(' · ')}>
    <p className="break-words">{row.task}</p>
    <p className="text-muted">Answer it in the tool that runs it.</p>
  </HomeRow>)}</>
}

export function HomeRuns({ runs, className }: { runs: Runs; className: string }) {
  return (
    <section className={className}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h2 className="text-sm font-semibold">Agent runs</h2>
        <span className={runs.stale ? 'text-xs text-danger' : 'text-xs text-muted'}>{asOf(runs)}</span>
      </div>
      {runs.problem && <p className="mt-1 text-muted">{runs.problem}</p>}
      <ul className="mt-1">
        {runs.rows.map((row) => <li key={row.key} className="flex items-start gap-3 border-t border-line py-2">
          <span className="min-w-0 flex-1 break-words">
            <span className="block">{row.task}</span>
            {row.run && <span className="block text-xs text-muted">{row.run}</span>}
          </span>
          <span className={row.waiting ? 'shrink-0 text-xs font-medium' : 'shrink-0 text-xs text-muted'}>{row.state}</span>
        </li>)}
      </ul>
    </section>
  )
}
