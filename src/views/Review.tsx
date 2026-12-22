import { areaColor } from '@/lib/areaColor'
import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, ClipboardCheck } from 'lucide-react'
import { addDays, fmtDuration, isoDate, isoWeek, parseDate, weekStart } from '@shared/time'
import { summarizeBaseline } from '@shared/ratings'
import { dayWords, rangeWords, weekdayWords } from '@shared/tokens'
import { useStore } from '@/store/app'
import { cx, inlineMd } from '@/lib/util'
import { BudgetBars } from '@/components/BudgetBars'
import { PrioritiesPanel } from '@/components/PrioritiesPanel'
import { Button, Dot, Header } from '@/components/ui'
import { DueList } from '@/components/DueList'
import { WeeklyReview } from '@/components/WeeklyReview'

export function Review() {
  const { state, day, setDay, missedFocus } = useStore()
  const s = state!
  const [reviewing, setReviewing] = useState(false)
  const start = weekStart(parseDate(day))
  const week = isoWeek(start)
  const log = [...(s.vault.weeks[week]?.log ?? [])].sort((a, b) => a.start.localeCompare(b.start))
  const actual = log.reduce((a, l) => a + l.actualMin, 0)
  const planned = log.reduce((a, l) => a + l.plannedMin, 0)
  const base = summarizeBaseline(s.vault.weeks[week])
  const missed = s.vault.weeks[week]?.ratings?.filter((r) => r.missed) ?? []
  const focused = missedFocus?.week === week ? missedFocus.index : -1
  const focusedRow = useRef<HTMLDivElement>(null)
  useEffect(() => {
    focusedRow.current?.scrollIntoView({ block: 'center' })
    focusedRow.current?.focus({ preventScroll: true })
  }, [missedFocus])
  const skipped = log.filter((l) => l.status === 'skipped').length
  const weekEnd = isoDate(addDays(start, 6))
  const slipped = s.vault.tasks.filter((t) => !t.done && t.due && !t.dueFromParent && t.due <= weekEnd)
  const doneThisWeek = log.flatMap((l) => l.taskIds ?? []).map((id) => s.vault.tasks.find((t) => t.id === id)).filter((t) => t?.done)

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      <Header title={rangeWords(isoDate(start), weekEnd, new Date())} sub="Weekly review">
        <Button kind="primary" onClick={() => setReviewing(true)} label="Review & plan the week" title="Guided weekly review: last week, tidy, focus, hours, re-plan and sync">
          <ClipboardCheck size={13} />
        </Button>
        <Button onClick={() => setDay(isoDate(addDays(start, -7)))} title="Previous week">
          <ChevronLeft size={14} />
        </Button>
        <Button onClick={() => setDay(isoDate(new Date()))} title="This week">
          <span className="@max-3xl:hidden">This week</span>
          <span className="@3xl:hidden">Now</span>
        </Button>
        <Button onClick={() => setDay(isoDate(addDays(start, 7)))} title="Next week">
          <ChevronRight size={14} />
        </Button>
      </Header>
      <div className="flex-1 min-h-0 flex @max-5xl:flex-col @max-5xl:overflow-y-auto">
        <div className="flex-1 overflow-y-auto px-6 @max-3xl:px-4 py-5 min-w-0 @max-5xl:flex-none @max-5xl:overflow-visible">
          <div className="grid grid-cols-3 @max-3xl:grid-cols-2 gap-3 mb-6">
            <Stat label="Time logged" value={log.length ? fmtDuration(actual) : 'Nothing yet'} note={planned ? `of ${fmtDuration(planned)} planned` : 'Log a block to see it here'} />
            <Stat
              label="Against plan"
              value={!log.length ? 'No data yet' : actual === planned ? 'On plan' : `${fmtDuration(Math.abs(actual - planned))} ${actual > planned ? 'over' : 'under'}`}
              tone={!log.length ? undefined : actual >= planned ? 'ok' : 'warn'}
            />
            {skipped > 0 && <Stat label="Blocks skipped" value={String(skipped)} tone="warn" />}
          </div>

          <h2 className="text-[14px] font-semibold mb-3">Baseline</h2>
          <div className="grid grid-cols-3 @max-3xl:grid-cols-2 gap-3 mb-6">
            <Stat label="Inbox and admin time" value={base.minutes ? fmtDuration(base.minutes) : 'None timed'} note="Time a timer titled inbox or admin" />
            <Stat label="Rated useful" value={base.rated ? `${base.useful} of ${base.rated}` : 'Not rated yet'} note="Thumbs on mail cards and the brief" />
            <Stat label="Missed" value={base.misses ? String(base.misses) : 'None reported'} note="“Something was missed” on Home" />
          </div>

          {missed.length > 0 && (
            <div className="-mt-3 mb-6">
              <h3 className="text-[12.5px] font-semibold mb-1">Missed this week</h3>
              {missed.map((r, i) => (
                <div key={i} ref={i === focused ? focusedRow : undefined} tabIndex={i === focused ? -1 : undefined} aria-current={i === focused || undefined}
                  className={cx('flex gap-3 py-1 px-1.5 -mx-1.5 rounded-md outline-none text-[12.5px]', i === focused && 'bg-accent-soft')}>
                  <span className="shrink-0 text-muted">{dayWords(r.date, new Date())}</span>
                  <span className="min-w-0 break-words">{r.note || 'No note'}</span>
                </div>
              ))}
            </div>
          )}

          <h2 className="text-[14px] font-semibold mb-3">Budgets</h2>
          <BudgetBars week={week} wide />

          <h2 className="text-[13px] font-semibold mt-9 mb-2">Logged blocks</h2>
          {!log.length && <p className="text-[12.5px] text-faint">Nothing logged yet. Click a block in the calendar to log your time.</p>}
          <div className="flex flex-col">
            {log.map((l) => (
              <div key={l.blockId} className="flex items-center gap-3 py-2 border-b border-line/40 text-[12.5px]">
                <span className="w-28 shrink-0 whitespace-nowrap text-muted">
                  {weekdayWords(l.date, new Date())} {l.start.slice(11, 16)}
                </span>
                <Dot color={areaColor(s, l.category)} />
                <span className="flex-1 min-w-0 truncate">
                  {l.title}
                  {l.note && <span className="text-muted">: {l.note}</span>}
                </span>
                <span className={cx('w-16 shrink-0 text-right text-[12px] @max-xl:hidden', l.status === 'skipped' ? 'text-warn' : 'text-muted')}>{l.status}</span>
                <span className="shrink-0 whitespace-nowrap text-right">
                  {fmtDuration(l.actualMin)} <span className="text-faint">/ {fmtDuration(l.plannedMin)}</span>
                </span>
              </div>
            ))}
          </div>

          {doneThisWeek.length > 0 && (
            <>
              <h2 className="text-[14px] font-semibold mt-9 mb-2">Finished in logged blocks</h2>
              {doneThisWeek.map((t) => (
                <div key={t!.id} className="text-[12.5px] py-0.5 text-muted" dangerouslySetInnerHTML={{ __html: '✓ ' + inlineMd(t!.title) }} />
              ))}
            </>
          )}

          <h2 className="text-[14px] font-semibold mt-9 mb-3">Due by the end of the week</h2>
          <DueList tasks={slipped} />
        </div>
        <div className="w-[380px] shrink-0 border-l border-line/50 flex flex-col min-h-0 bg-panel @max-5xl:w-auto @max-5xl:min-h-[480px] @max-5xl:border-l-0 @max-5xl:border-t border-line/50">
          <PrioritiesPanel />
        </div>
      </div>
      {reviewing && <WeeklyReview onClose={() => setReviewing(false)} />}
    </div>
  )
}

function Stat({ label, value, tone, note }: { label: string; value: string; tone?: 'ok' | 'warn'; note?: string }) {
  return (
    <div className="rounded-lg bg-panel shadow-sm px-4 py-3.5 min-w-0">
      <div className="text-[11px] text-muted truncate" title={label}>{label}</div>
      <div className={cx('text-[20px] font-semibold mt-0.5 truncate', tone === 'ok' && 'text-ok', tone === 'warn' && 'text-warn')}>{value}</div>
      {note && <div className="text-[11px] text-faint">{note}</div>}
    </div>
  )
}
