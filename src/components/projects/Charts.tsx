// The four charts of a project's dashboard, hand-drawn. Nothing here changes a file.
import { useEffect, useState, type MouseEvent, type ReactNode } from 'react'
import type { ProjectDashboard, ProjectHistory } from '@shared/dashboard'
import { addDays, fmtDuration, isoDate, parseDate, weekStart } from '@shared/time'
import { dayWords, weekdayWords } from '@shared/tokens'
import { api } from '@/lib/api'
import { useStore } from '@/store/app'
import { burnUp, compareWith, plannedLogged, runway, workedDays, type BurnUp, type Unit } from '@/lib/projects'
import { cx } from '@/lib/util'
import { Segmented } from '@/components/ui'

const num = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(1))
const day = (iso: string) => dayWords(iso, new Date())
const sw = (color: string, dash?: string) => (
  <svg viewBox="0 0 16 6" aria-hidden="true" className="w-4 h-1.5"><path d="M1 3h14" stroke={color} strokeWidth={2} strokeLinecap="round" strokeDasharray={dash} /></svg>
)
const swatch = (color: string) => <i className="size-2.5 rounded-[3px]" style={{ background: color }} />

export function Card({ title, extra, children }: { title: string; extra?: ReactNode; children: ReactNode }) {
  return (
    <section className="min-w-0 rounded-lg bg-panel shadow-sm px-4 py-3.5" aria-label={title}>
      <div className="flex items-center gap-2 min-h-[22px]">
        <h3 className="flex-1 min-w-0 text-[13px] font-semibold text-muted">{title}</h3>
        {extra}
      </div>
      {children}
    </section>
  )
}

export const EmptyLine = ({ children }: { children: ReactNode }) => <p className="pt-2 pb-0.5 text-muted">{children}</p>

const Kpi = ({ value, note }: { value: ReactNode; note: ReactNode }) => (
  <div className="mt-1 text-[19px] font-bold tabular-nums">{value}<small className="ml-1.5 text-[12px] font-medium text-muted">{note}</small></div>
)

/** One tooltip for every mark with a `data-tip` inside. */
function Tips({ children }: { children: ReactNode }) {
  const [tip, setTip] = useState<{ x: number; y: number; text: string }>()
  const move = (e: MouseEvent) => {
    const text = (e.target as Element).closest('[data-tip]')?.getAttribute('data-tip')
    setTip(text ? { x: Math.min(e.clientX + 12, window.innerWidth - 260), y: e.clientY + 14, text } : undefined)
  }
  return (
    <div onMouseMove={move} onMouseLeave={() => setTip(undefined)}>
      {children}
      {tip && <div role="tooltip" className="pointer-events-none fixed z-50 max-w-60 rounded-md bg-raised px-2 py-1 text-[11.5px] shadow-pop" style={{ left: tip.x, top: tip.y }}>{tip.text}</div>}
    </div>
  )
}

/** The same numbers as text, for screen readers and anyone who wants them exactly. */
function AsTable({ head, rows }: { head: string[]; rows: (string | number)[][] }) {
  return (
    <details className="mt-1.5 text-[11.5px] text-muted">
      <summary className="text-faint">Show as table</summary>
      <table className="mt-1 w-full tabular-nums">
        <thead>
          <tr>{head.map((h) => <th key={h} scope="col" className="text-left font-semibold pr-3">{h}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} className="pr-3 align-top">{c}</td>)}</tr>)}
        </tbody>
      </table>
    </details>
  )
}

function Say({ kind, children }: { kind: 'warn' | 'ok' | 'info'; children: ReactNode }) {
  return (
    <div className="mt-1.5 flex items-start gap-2 text-[12.5px] leading-snug">
      <span aria-hidden="true" className={cx('mt-px grid size-4 shrink-0 place-items-center rounded-full text-[11px] font-bold', kind === 'warn' ? 'bg-warn-soft text-warn' : kind === 'ok' ? 'bg-ok-soft text-ok' : 'bg-sunken text-muted')}>
        {kind === 'warn' ? '!' : kind === 'ok' ? '✓' : 'i'}
      </span>
      <span>{children}</span>
    </div>
  )
}

export function BurnUpCard({ project }: { project: ProjectDashboard }) {
  const s = useStore((st) => st.state)!
  const [history, setHistory] = useState<ProjectHistory | null>()
  const [picked, setUnit] = useState<Unit>('hours')
  useEffect(() => {
    let current = true
    void api.projectHistory(project.id).then((h) => current && setHistory(h), () => current && setHistory(null))
    return () => {
      current = false
    }
  }, [project.id, s.vault])
  const title = 'Progress and forecast'
  if (history === undefined) return <Card title={title}><EmptyLine>Reading the vault’s history…</EmptyLine></Card>
  if (history === null) return <Card title={title}><EmptyLine>The vault’s history can’t be read.</EmptyLine></Card>

  const hasHours = history.points.some((p) => p.totalMin > 0)
  const unit: Unit = hasHours ? picked : 'tasks'
  const toggle = hasHours && <Segmented<Unit> label="Count by" value={unit} onChange={setUnit} options={[{ key: 'tasks', label: 'Tasks' }, { key: 'hours', label: 'Est. hours' }]} />
  const f = burnUp(history, unit, compareWith(s.vault.tasks, project))
  if (f.state === 'empty')
    return <Card title={title} extra={toggle}><EmptyLine>No tasks yet. Once tasks sit under a heading for this project, this shows done against total over time and when you are likely to finish.</EmptyLine></Card>
  const u = unit === 'hours' ? ' h' : ''
  const n = f.scope.length - 1
  // Growth counts from the first week whose total is known.
  const since = Math.max(f.first, f.known)
  const grew = f.scope[n] - f.scope[since]
  const unestimated = history.points[n].unestimated
  return (
    <Card title={title} extra={toggle}>
      <Kpi value={`${num(f.done[n])} of ${num(f.scope[n])}${u}`} note={`${unit === 'hours' ? 'estimated hours done' : 'tasks done'}${grew > 0 ? ` · scope +${num(grew)}${u} since ${day(pointDay(since, n))}` : ''}`} />
      {unit === 'hours' && unestimated > 0 && <p className="mt-1 text-[11.5px] text-warn">{unestimated} {unestimated === 1 ? 'task has no estimate and counts' : 'tasks have no estimate and count'} as 0 h.</p>}
      <Forecast f={f} unit={unit} />
      <BurnUpChart f={f} unit={unit} />
      {f.state === 'forecast' && <p className="mt-1 text-[11.5px] text-faint">The forecast assumes the scope stops growing.</p>}
      {f.known > 0 && (
        <p className="mt-1 text-[11.5px] text-faint">
          {history.git ? 'The vault’s git history doesn’t reach back further' : 'This vault has no git history'}: how the total grew before {f.known === n ? 'today' : day(pointDay(f.known, n))} isn’t known. Earlier finished tasks come from the check-off log and the done archive.
          {!!history.points[n].undated && ` ${history.points[n].undated} finished without a date ${history.points[n].undated === 1 ? 'is' : 'are'} only counted now.`}
        </p>
      )}
      <AsTable head={['Week', 'Done', 'Total']} rows={f.scope.map((v, i) => [i === n ? 'Now' : `to ${day(pointDay(i, n))}`, `${num(f.done[i])}${u}`, i < f.known ? 'not known' : `${num(v)}${u}`]).slice(Math.max(0, f.first))} />
    </Card>
  )
}

/** The day a point stands for: the Sunday that ended its week, or today. */
function pointDay(i: number, n: number): string {
  const now = new Date()
  return isoDate(i >= n ? addDays(now, (i - n) * 7) : addDays(weekStart(now), -7 * (n - 1 - i) - 1))
}

function Forecast({ f, unit }: { f: BurnUp; unit: Unit }) {
  const n = f.scope.length - 1
  if (f.state === 'finished') return <Say kind="ok">{unit === 'hours' && f.scope[n] ? `All tasks done, ${num(f.scope[n])} estimated hours.` : 'All tasks done.'}</Say>
  if (f.state === 'unestimated') return <Say kind="info">No estimated work is left, so there is no forecast in hours. Estimate the open tasks, or count by tasks.</Say>
  if (f.state === 'short') return <Say kind="info">Can’t forecast yet: it needs three weeks of history; this project has {f.history}.</Say>
  if (f.state === 'idle') return <Say kind="info">No {unit === 'hours' ? 'estimated work' : 'tasks'} finished in the last {f.weeks} weeks, so there is no forecast.</Say>
  if (f.state !== 'forecast') return null
  const pace = `${num(Math.round(f.pace! * 10) / 10)} ${unit === 'hours' ? 'h' : 'tasks'} a week`
  const late = f.late
  const days = (d: number) => `${d} day${d === 1 ? '' : 's'}`
  return (
    <Say kind={late !== undefined && late > 0 ? 'warn' : 'ok'}>
      At this pace ({pace}, last {f.weeks} weeks) you finish on <b>{day(f.finish!)}</b>.{' '}
      {late === undefined ? 'No deadline to compare with.' : `That is ${late === 0 ? 'the day of' : `${days(Math.abs(late))} ${late > 0 ? 'after' : 'before'}`} ${f.deadline!.label} (${day(f.deadline!.day)}).`}
    </Say>
  )
}

function BurnUpChart({ f, unit }: { f: BurnUp; unit: Unit }) {
  const W = 600
  const H = 230
  const L = 34
  const R = 64
  const T = 16
  const B = 26
  const n = f.scope.length - 1
  const u = unit === 'hours' ? ' h' : ''
  const dueAt = f.deadline ? n + (parseDate(f.deadline.day).getTime() - parseDate(isoDate(new Date())).getTime()) / (7 * 86_400_000) : undefined
  const end = Math.min(n + 10, Math.max(n + 2, f.left ? n + f.left + 0.6 : n + 1, dueAt ? dueAt + 0.6 : 0))
  const step = unit === 'hours' ? 10 : 2
  const top = Math.max(4, Math.ceil((Math.max(...f.scope) * 1.15) / step) * step)
  // A young project doesn't get weeks of empty axis.
  const x0 = Math.max(0, f.first - 1)
  const x = (i: number) => L + ((W - L - R) * (i - x0)) / (end - x0)
  const y = (v: number) => T + (H - T - B) * (1 - v / top)
  const path = (a: number[], from = f.first) => a.map((v, i) => [i, v]).filter(([i]) => i >= from).map(([i, v], j) => `${j ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(' ')
  const fx = f.left ? Math.min(n + f.left, end) : 0
  const fy = f.left ? f.done[n] + f.pace! * (fx - n) : 0
  const late = (f.late ?? 0) > 0
  const since = Math.max(f.first, f.known)
  const marked = dueAt !== undefined && dueAt >= x0 && dueAt <= end
  const flip = marked && x(dueAt) > W - R - 150
  const labels: number[] = []
  for (let i = x0 + ((n - x0) % 2); i <= end; i += 2) labels.push(i)
  return (
    <Tips>
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-2.5 block h-auto w-full overflow-visible text-[10.5px] tabular-nums fill-faint" role="img"
        aria-label={`Burn-up in ${unit}: ${num(f.done[n])} of ${num(f.scope[n])} done; scope grew from ${num(f.scope[since])} to ${num(f.scope[n])}${f.finish ? `; forecast finish ${day(f.finish)}` : ''}.`}>
        {[0, top / 2, top].map((t) => (
          <g key={t}>
            <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke="var(--chart-grid)" />
            <text x={L - 8} y={y(t) + 3.5} textAnchor="end">{t}{u}</text>
          </g>
        ))}
        <line x1={x(n)} x2={x(n)} y1={T} y2={H - B} stroke="var(--color-line-strong)" />
        <text x={x(n)} y={T - 4} textAnchor="middle" className="fill-muted">Today</text>
        {marked && (
          <g>
            <line x1={x(dueAt)} x2={x(dueAt)} y1={T} y2={H - B} stroke={late ? 'var(--color-warn)' : 'var(--color-line-strong)'} strokeWidth={1.5} />
            <text x={x(dueAt) + (flip ? -4 : 4)} y={T + 9} textAnchor={flip ? 'end' : 'start'} className={cx('font-semibold', late ? 'fill-warn' : 'fill-muted')}>
              {f.deadline!.label.length > 28 ? `${f.deadline!.label.slice(0, 27)}…` : f.deadline!.label}, {day(f.deadline!.day)}
            </text>
          </g>
        )}
        <path d={`${path(f.done)} L${x(n)} ${y(0)} L${x(f.first)} ${y(0)} Z`} fill="var(--chart-fill)" />
        <path d={path(f.scope, since)} stroke="var(--color-muted)" strokeWidth={2} fill="none" strokeLinejoin="round" />
        <path d={`M${x(n)} ${y(f.scope[n])} L${x(end)} ${y(f.scope[n])}`} stroke="var(--color-muted)" strokeWidth={1.5} strokeDasharray="2 4" fill="none" />
        <path d={path(f.done)} stroke="var(--color-accent)" strokeWidth={2} fill="none" strokeLinejoin="round" />
        {f.left !== undefined && (
          <g>
            <path d={`M${x(n)} ${y(f.done[n])} L${x(fx)} ${y(fy)}`} stroke="var(--color-accent)" strokeWidth={2} strokeDasharray="5 4" fill="none" />
            <circle cx={x(fx)} cy={y(fy)} r={4} fill="var(--color-panel)" stroke="var(--color-accent)" strokeWidth={2} data-tip={`Forecast: done on ${day(f.finish!)}`} />
            <text x={x(fx) - 6} y={y(fy) - 9} textAnchor="end" className="fill-ink font-semibold">{n + f.left > end ? '→ ' : '≈ '}{day(f.finish!)}</text>
          </g>
        )}
        {f.scope.map((v, i) => i >= f.first && <circle key={i} cx={x(i)} cy={y(f.done[i])} r={7} fill="transparent" data-tip={`${i === n ? 'Now' : `Week to ${day(pointDay(i, n))}`}: ${num(f.done[i])}${i < f.known ? `${u} done, total not known` : ` of ${num(v)}${u} done`}`} />)}
        <text x={x(end) + 6} y={y(f.scope[n]) + 4} className="fill-muted">Total {num(f.scope[n])}{u}</text>
        <text x={x(n) + 6} y={y(f.done[n]) + 14 > H - B ? y(f.done[n]) - 6 : y(f.done[n]) + 14} className="fill-ink font-semibold">Done {num(f.done[n])}{u}</text>
        {labels.map((i) => <text key={i} x={x(i)} y={H - 7} textAnchor="middle" className={cx(i === n && 'fill-ink font-semibold')}>{parseDate(pointDay(i, n)).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</text>)}
      </svg>
      <div className="mt-1.5 flex flex-wrap gap-x-3.5 gap-y-1 text-[11.5px] text-muted">
        <span className="inline-flex items-center gap-1.5">{sw('var(--color-muted)')}Total (scope)</span>
        <span className="inline-flex items-center gap-1.5">{sw('var(--color-accent)')}Done</span>
        {f.left !== undefined && <span className="inline-flex items-center gap-1.5">{sw('var(--color-accent)', '4 3')}Forecast at the recent pace</span>}
      </div>
    </Tips>
  )
}

const RUNWAY_ROWS = 6

export function RunwayCard({ project }: { project: ProjectDashboard }) {
  const s = useStore((st) => st.state)!
  const { rows, overdue, minutes } = runway(s.vault.tasks, project)
  const title = 'Deadline runway'
  if (!rows.length) return <Card title={title}><EmptyLine>No deadlines. Give a task a due date (<code>due:2027-01-15</code>) and it shows here on a line from today.</EmptyLine></Card>
  const span = Math.max(42, Math.ceil((Math.max(...rows.map((r) => r.days)) + 4) / 7) * 7)
  const pos = (d: number) => (d < 0 ? 6 : 12 + (88 * d) / span)
  const every = Math.ceil(span / 7 / 12) * 7
  const ticks: number[] = []
  for (let d = every; d < span; d += every) ticks.push(d)
  const cols = 'grid grid-cols-[minmax(0,1.15fr)_minmax(0,2fr)_118px] gap-3 @max-3xl:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)_92px] @max-3xl:gap-2 items-center'
  const today = new Date()
  return (
    <Card title={title} extra={<span className="text-[11.5px] text-faint @max-3xl:hidden">click a deadline to open the task</span>}>
      <p className="mt-0.5 text-[11.5px] text-faint">
        {rows.length} open deadline{rows.length > 1 ? 's' : ''}
        {overdue > 0 && <>, <b className="text-danger">{overdue} overdue</b></>}
        {minutes > 0 && ` · ~${fmtDuration(minutes)} of estimated work left on them`}
      </p>
      <Tips>
        <div className="mt-2.5">
          <div className={cx(cols, 'h-[18px] text-[10.5px] text-faint')} aria-hidden="true">
            <span />
            <div className="relative h-full">
              {rows.some((r) => r.days < 0) && <span className="absolute left-0 text-danger">Late</span>}
              <span className="absolute left-[12%] pl-1 font-semibold text-ink">Today</span>
              {/* A narrow window has room for one date beside "Today": the last. */}
              {ticks.filter((_, i) => i % 2).map((d, i, shown) => <span key={d} className={`absolute -translate-x-1/2 whitespace-nowrap ${i < shown.length - 1 ? '@max-3xl:hidden' : ''}`} style={{ left: `${pos(d)}%` }}>{day(isoDate(addDays(today, d)))}</span>)}
            </div>
            <span />
          </div>
          {rows.slice(0, RUNWAY_ROWS).map((r) => (
            <button key={r.id} onClick={() => useStore.getState().openTask(r.id)} className={cx(cols, 'w-full h-8 border-t border-line text-left hover:bg-hover')}>
              <span className="min-w-0 truncate pl-0.5">{r.title}</span>
              <span className="relative block h-full" aria-hidden="true">
                {r.days < 0 && <span className="absolute inset-y-0 left-0 w-[12%] bg-danger/10" />}
                {ticks.map((d) => <span key={d} className="absolute inset-y-0 w-px" style={{ left: `${pos(d)}%`, background: 'var(--chart-grid)' }} />)}
                <span className="absolute inset-y-0 left-[12%] w-px bg-line-strong" />
                {r.days >= 0 && <span className="absolute top-1/2 left-[12%] -mt-px h-0.5 rounded-sm bg-line-strong" style={{ width: `${pos(r.days) - 12}%` }} />}
                <span data-tip={`${r.title}: ${weekdayWords(r.day, today)}`} className={cx('absolute top-1/2 -mt-[5px] -ml-[5px] size-2.5 ring-2 ring-panel', r.overdue ? 'bg-danger rotate-45 rounded-[2px]' : 'bg-accent rounded-full')} style={{ left: `${pos(r.days)}%` }} />
              </span>
              <span className="pr-0.5 text-right text-[11.5px] leading-tight text-muted">
                <b className={cx('block font-semibold', r.overdue ? 'text-danger' : 'text-ink')}>{r.days < 0 ? `${-r.days} day${r.days < -1 ? 's' : ''} overdue` : r.overdue ? 'overdue' : r.days === 0 ? 'today' : r.days < 7 ? weekdayWords(r.day, today) : day(r.day)}</b>
                {r.minutes === null ? 'no estimate' : `~${fmtDuration(r.minutes)} left`}
              </span>
            </button>
          ))}
          {rows.length > RUNWAY_ROWS && <p className="border-t border-line pt-2 text-[12px] text-muted">and {rows.length - RUNWAY_ROWS} more in Tasks</p>}
        </div>
      </Tips>
      <AsTable head={['Task', 'Due', 'Estimate left']} rows={rows.map((r) => [r.title, `${day(r.day)}${r.overdue ? ' (overdue)' : ''}`, r.minutes === null ? 'no estimate' : fmtDuration(r.minutes)])} />
    </Card>
  )
}

export function PlannedCard({ project }: { project: ProjectDashboard }) {
  const s = useStore((st) => st.state)!
  const weeks = plannedLogged(s, project)
  const title = 'Planned vs logged, per week'
  if (!weeks.some((w) => w.planned || w.logged))
    return <Card title={title}><EmptyLine>Nothing planned or logged in the last 8 weeks. Blocks the planner schedules for this project and time you log show up here by week.</EmptyLine></Card>
  const W = 460
  const H = 170
  const L = 28
  const R = 6
  const T = 10
  const B = 22
  const n = weeks.length - 1
  const top = Math.max(2, Math.ceil(Math.max(...weeks.flatMap((w) => [w.planned, w.logged])) / 60))
  const gw = (W - L - R) / weeks.length
  const bw = Math.min(14, gw / 2 - 4)
  const y = (h: number) => T + (H - T - B) * (1 - h / top)
  const bar = (min: number, at: number, fill: string) => min > 0 && <path d={`M${at} ${y(0)} V${Math.min(y(min / 60) + 3, y(0))} q0 -3 3 -3 h${bw - 6} q3 0 3 3 V${y(0)} Z`} fill={fill} />
  const past = weeks.slice(0, n)
  const planned = past.reduce((a, w) => a + w.planned, 0)
  const logged = past.reduce((a, w) => a + w.logged, 0)
  const say = (w: (typeof weeks)[number], i: number) => `${w.week.slice(5)}: ${fmtDuration(w.planned)} planned, ${fmtDuration(w.logged)} logged${i === n ? ' so far' : ''}`
  return (
    <Card title={title}>
      <Kpi value={planned ? `${Math.round((100 * logged) / planned)}%` : '—'} note={`of planned time logged, ${n} full weeks`} />
      <Tips>
        <svg viewBox={`0 0 ${W} ${H}`} className="mt-2.5 block h-auto w-full text-[10.5px] tabular-nums fill-faint" role="img"
          aria-label={`Planned and logged hours for the last ${weeks.length} weeks: ${fmtDuration(weeks.reduce((a, w) => a + w.planned, 0))} planned, ${fmtDuration(weeks.reduce((a, w) => a + w.logged, 0))} logged.`}>
          {[0, top / 2, top].map((t) => (
            <g key={t}>
              <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke="var(--chart-grid)" />
              <text x={L - 6} y={y(t) + 3.5} textAnchor="end">{num(t)}h</text>
            </g>
          ))}
          {weeks.map((w, i) => {
            const cx_ = L + gw * i + gw / 2
            return (
              <g key={w.monday}>
                {bar(w.planned, cx_ - bw - 1, 'var(--chart-plan)')}
                {bar(w.logged, cx_ + 1, 'var(--color-accent)')}
                <rect x={cx_ - gw / 2} y={T} width={gw} height={H - T - B} fill="transparent" data-tip={say(w, i)} />
                <text x={cx_} y={H - 7} textAnchor="middle" className={cx(i === n && 'fill-ink font-semibold')}>{i === n ? 'now' : w.week.slice(5)}</text>
              </g>
            )
          })}
        </svg>
      </Tips>
      <div className="mt-1.5 flex flex-wrap items-center gap-x-3.5 gap-y-1 text-[11.5px] text-muted">
        <span className="inline-flex items-center gap-1.5">{swatch('var(--chart-plan)')}Planned</span>
        <span className="inline-flex items-center gap-1.5">{swatch('var(--color-accent)')}Logged</span>
        <span className="ml-auto">This week: {fmtDuration(weeks[n].logged)} of {fmtDuration(weeks[n].planned)} so far</span>
      </div>
      <AsTable head={['Week', 'Planned', 'Logged']} rows={weeks.map((w, i) => [i === n ? `${w.week.slice(5)} (so far)` : w.week.slice(5), fmtDuration(w.planned), fmtDuration(w.logged)])} />
    </Card>
  )
}

export function WorkedCard({ project }: { project: ProjectDashboard }) {
  const s = useStore((st) => st.state)!
  const { days, worked, gap, fromArchive } = workedDays(s, project)
  const extra = <span className="text-[11.5px] text-faint">last 16 weeks</span>
  if (!worked) return <Card title="Days worked" extra={extra}><EmptyLine>No days with logged time or finished tasks yet. Each day you work on the project fills a square here.</EmptyLine></Card>
  const C = 12
  const G = 3
  const L = 24
  const T = 14
  const weeks = Math.ceil(days.length / 7)
  const W = L + weeks * (C + G)
  const H = T + 7 * (C + G)
  const today = new Date()
  const months: { w: number; name: string }[] = []
  let last = -1
  for (let w = 0; w < weeks; w++) {
    const d = parseDate(days[w * 7].day)
    if (d.getMonth() !== last) months.push({ w, name: d.toLocaleDateString('en-US', { month: 'short' }) })
    last = d.getMonth()
  }
  const say = (d: (typeof days)[number]) =>
    `${weekdayWords(d.day, today)}: ${d.level ? [d.minutes && `${fmtDuration(d.minutes)} logged`, d.done && `${d.done} task${d.done > 1 ? 's' : ''} done`].filter(Boolean).join(', ') : 'nothing'}`
  return (
    <Card title="Days worked" extra={extra}>
      <Kpi value={worked} note={`of the last ${days.length} days`} />
      <Tips>
        <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className="mt-2.5 block h-auto max-w-full text-[10px] fill-faint" role="img" aria-label={`Worked on ${worked} of the last ${days.length} days. Longest gap ${gap} days.`}>
          {months.map((m) => <text key={m.w} x={L + m.w * (C + G)} y={10}>{m.name}</text>)}
          {['Mon', '', 'Wed', '', 'Fri'].map((name, d) => name && <text key={name} x={0} y={T + d * (C + G) + 10}>{name}</text>)}
          {days.map((d, i) => <rect key={d.day} x={L + Math.floor(i / 7) * (C + G)} y={T + (i % 7) * (C + G)} width={C} height={C} rx={2.5} fill={`var(--heat-${d.level})`} data-tip={say(d)} />)}
        </svg>
      </Tips>
      <div className="mt-1.5 flex items-center gap-[3px] text-[11px] text-faint">
        Less {[0, 1, 2, 3, 4].map((i) => <i key={i} className="size-2.5 rounded-[2px]" style={{ background: `var(--heat-${i})` }} />)} More
        <span className="ml-auto">Longest gap: {gap} day{gap === 1 ? '' : 's'}</span>
      </div>
      {fromArchive > 0 && <p className="mt-1 text-[11.5px] text-faint">A task finished without a check-off shows on the day it was archived.</p>}
      <AsTable head={['Day', 'Logged', 'Tasks done']} rows={days.filter((d) => d.level).reverse().map((d) => [day(d.day), fmtDuration(d.minutes), d.done])} />
    </Card>
  )
}
