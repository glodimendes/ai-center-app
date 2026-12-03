import { NO_AREA } from '@shared/categories'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { AlertTriangle, CalendarClock, Dumbbell, Flag, Inbox, Loader2, Mail, Plus, RefreshCw, Sparkles, Timer } from 'lucide-react'
import type { BriefData, Block, CalEvent, Task } from '@shared/types'
import { addDays, fmtDuration, fmtHM, isoDate, minutesOfDay } from '@shared/time'
import { api } from '@/lib/api'
import { act, useStore } from '@/store/app'
import { blockMinutes, blockTitle, logFor } from '@/lib/plan'
import { greetingFor } from '@/lib/greeting'
import { inline } from '@/lib/markdown'
import { calendarColor, categoryOf, cx, inlineMd, relDay } from '@/lib/util'
import { Button, Dot, Header } from '@/components/ui'
import { Feed } from '@/components/Feed'
import { SetupChecklist, SetupNotice } from '@/components/SetupPanel'

const RIBBON_START = 7
const RIBBON_END = 23

/** Morning overview: the day as a ribbon plus cards. Codex's emailed brief fills the attention cards. */
export function Brief() {
  const s = useStore((st) => st.state)!
  const { go, setDay, selectBlock } = useStore()
  const today = isoDate(new Date())
  const [brief, setBrief] = useState<BriefData | null>(null)
  const [progress, setProgress] = useState<string[]>([])
  const [added, setAdded] = useState<Set<string>>(new Set())

  useEffect(() => {
    void api.getBrief(today).then(setBrief)
  }, [today, s])
  useEffect(() => window.api.onBriefProgress((l) => setProgress((p) => (p.at(-1) === l ? p : [...p.slice(-5), l]))), [])
  useEffect(() => {
    if (s.brief.running) setProgress([])
  }, [s.brief.running])

  const items = useMemo(() => {
    const ignored = new Set(s.vault.preferences.ignoreCalendars)
    const hidden = new Set(s.settings.hiddenCalendars ?? [])
    const blockEvents = new Set(s.plan.blocks.map((b) => b.eventId).filter(Boolean))
    const events = s.events.filter(
      (e) => !e.allDay && !e.plannerBlockId && !blockEvents.has(e.id) && !ignored.has(e.calendarName) && !hidden.has(e.calendarName) && e.start.slice(0, 10) === today
    )
    const blocks = s.plan.blocks.filter((b) => b.start.slice(0, 10) === today)
    return { events, blocks }
  }, [s, today])

  const hiddenCals = new Set(s.settings.hiddenCalendars ?? [])
  const allDay = s.events.filter((e) => e.allDay && !hiddenCals.has(e.calendarName) && e.start.slice(0, 10) <= today && e.end.slice(0, 10) > today)
  const trainingKey = s.vault.preferences.training.category
  const work = items.blocks.filter((b) => b.kind !== 'break' && b.category !== trainingKey && b.category !== NO_AREA)
  const byArea = new Map<string, number>()
  for (const b of work) byArea.set(b.category, (byArea.get(b.category) ?? 0) + blockMinutes(b))
  const plannedMin = [...byArea.values()].reduce((a, b) => a + b, 0)
  const busyMin = items.events.reduce((a, e) => a + (new Date(e.end).getTime() - new Date(e.start).getTime()) / 60000, 0)
  const training = items.blocks.filter((b) => b.category === trainingKey)
  const toLog = s.plan.blocks.filter((b) => b.start.slice(0, 10) === today && b.kind !== 'break' && new Date(b.end) < new Date() && !logFor(s, b))

  const weekEnd = isoDate(addDays(new Date(), 7))
  const open = s.vault.tasks.filter((t) => !t.done && t.due && !t.dueFromParent)
  const staleCutoff = isoDate(addDays(new Date(), -s.vault.preferences.staleOverdueDays))
  const staleIds = new Set(open.filter((t) => t.due! < staleCutoff).map((t) => t.id))
  const overdue = open.filter((t) => t.due! < today && !staleIds.has(t.id))
  const dueToday = open.filter((t) => t.due === today)
  const dueWeek = open.filter((t) => t.due! > today && t.due! <= weekEnd).sort((a, b) => a.due!.localeCompare(b.due!))

  const codex = (name: RegExp) => brief?.codex?.sections.find((x) => name.test(x.title))
  const attention = codex(/email|attention/i)
  const priorities = codex(/priorit/i)
  const inboxSugg = (codex(/temporary inbox/i)?.body ?? '')
    .split('\n')
    .map((l) => l.match(/^\s*[-*]\s+(?:\[ \]\s*)?(.+)$/)?.[1]?.trim())
    .filter((x): x is string => Boolean(x) && !/^none\.?$/i.test(x!))
  const topTasks = s.plan.blocks
    .filter((b) => b.start.slice(0, 10) === today)
    .flatMap((b) => b.chunks.map((c) => c.taskId))
    .filter((id, i, a) => a.indexOf(id) === i)
    .map((id) => s.vault.tasks.find((t) => t.id === id))
    .filter((t): t is Task => Boolean(t) && !t!.done)
    .slice(0, 5)

  const greeting = greetingFor(new Date(), today)

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      <Header title={greeting} sub={new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}>
        <Button kind="ghost" disabled={s.brief.running} onClick={() => act(api.generateBrief())} label="Run daily brief" title="Run the daily brief now (Claude Haiku, read-only)">
          {s.brief.running ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />}
        </Button>
        {toLog.length > 0 && (
          <Button kind="ghost" onClick={() => (setDay(today), selectBlock(toLog[0].id), go('today'))} className="text-accent" title="Blocks from today that have ended and aren't logged yet">
            {toLog.length} block{toLog.length > 1 ? 's' : ''} to log
          </Button>
        )}
        <Button onClick={() => (setDay(today), go('today'))}>Open Today</Button>
      </Header>
      <div className="flex-1 overflow-y-auto">
        <div className="max-w-5xl mx-auto px-6 @max-3xl:px-4 py-8 flex flex-col gap-6">
          {s.brief.running && (
            <div className="rounded-lg bg-accent-soft px-4 py-2.5 text-[12.5px] flex items-center gap-2">
              <Loader2 size={14} className="animate-spin text-accent" />
              <span className="font-medium">Preparing today's brief…</span>
              <span className="text-muted truncate">{progress.at(-1) ?? 'Reading your todos, notes, calendar and email (read-only)'}</span>
            </div>
          )}
          {s.brief.error && !s.brief.running && (
            <div className="rounded-lg bg-warn-soft text-warn px-4 py-2.5 text-[12.5px] flex items-center gap-2">
              <AlertTriangle size={14} className="shrink-0" /> <span className="flex-1 min-w-0 break-words">Brief failed: {s.brief.error}</span>
              <Button onClick={() => act(api.generateBrief())}>Try again</Button>
            </div>
          )}
          <SetupNotice />
          <SetupChecklist />
          <Feed />
          <div className="grid grid-cols-4 @max-3xl:grid-cols-2 gap-4">
            <Stat icon={<Timer size={14} />} label="Planned work" value={fmtDuration(plannedMin)}>
              <div className="flex h-1.5 rounded-full overflow-hidden mt-2 bg-sunken">
                {[...byArea].map(([k, m]) => (
                  <div key={k} style={{ width: `${(m / Math.max(plannedMin, 1)) * 100}%`, background: categoryOf(s, k).color }} title={`${categoryOf(s, k).label} ${fmtDuration(m)}`} />
                ))}
              </div>
            </Stat>
            <Stat icon={<CalendarClock size={14} />} label="In meetings / classes" value={fmtDuration(busyMin)} sub={items.events[0] ? `First at ${items.events[0].start.slice(11, 16)}` : 'No fixed events'} />
            <Stat icon={<Dumbbell size={14} />} label="Training" value={training.length ? training.map((b) => b.title).join(' + ') : 'Rest'} sub={training.length ? training.map((b) => `${b.start.slice(11, 16)}–${b.end.slice(11, 16)}`).join(', ') : undefined} />
            <Stat icon={<Flag size={14} />} label="Deadlines" value={`${dueToday.length} today`} sub={`${overdue.length} overdue · ${dueWeek.length} this week`} tone={overdue.length ? 'warn' : undefined} />
          </div>

          <Card title="Your day" icon={<CalendarClock size={14} />}>
            <Ribbon events={items.events} blocks={items.blocks} onPick={(id) => (setDay(today), selectBlock(id), go('today'))} />
            {allDay.length > 0 && <div className="mt-2 text-[11.5px] text-muted">All day: {allDay.map((e) => e.title).join(' · ')}</div>}
            {!s.calendar.connected && <div className="mt-2 text-[11.5px] text-faint">Calendar not connected: showing planned blocks only (Settings → Calendar).</div>}
          </Card>

          <div className="grid grid-cols-2 @max-3xl:grid-cols-1 gap-6">
            <Card title="Emails / attention" icon={<Mail size={14} />} source={attention ? 'AI brief' : undefined}>
              {attention ? <Md text={attention.body} limit={4} /> : <NoBrief running={s.brief.running} />}
            </Card>
            <Card title="Suggested priorities" icon={<Sparkles size={14} />} source={priorities ? 'AI brief' : 'From your plan'}>
              {priorities ? (
                <Md text={priorities.body} limit={4} />
              ) : (
                <ol className="list-decimal pl-5 text-[12.5px] space-y-1">
                  {topTasks.map((t) => (
                    <li key={t.id}>
                      <span dangerouslySetInnerHTML={{ __html: inlineMd(t.title) }} /> <span className="text-faint text-[11px]">{categoryOf(s, t.category).label}</span>
                    </li>
                  ))}
                  {!topTasks.length && <span className="text-muted">Nothing planned today.</span>}
                </ol>
              )}
            </Card>
          </div>

          <div className="grid grid-cols-1 gap-6">
            <Card title="Due" icon={<Flag size={14} />}>
              <DueLists overdue={overdue} today={dueToday} week={dueWeek} limit={4} />
            </Card>
          </div>

          {inboxSugg.length > 0 && (
            <Card title="Suggested for TEMPORARY INBOX" icon={<Inbox size={14} />} source="Nothing is added until you click">
              <div className="flex flex-col gap-1.5">
                {inboxSugg.map((t) => (
                  <div key={t} className="flex items-center gap-2 text-[12.5px]">
                    <span className="flex-1" dangerouslySetInnerHTML={{ __html: inlineMd(t) }} />
                    {added.has(t) ? (
                      <span className="text-ok text-[11.5px]">Added</span>
                    ) : (
                      <Button
                        onClick={async () => {
                          await act(api.addTask(['TEMPORARY INBOX'], t.replace(/\*\*/g, '')))
                          setAdded(new Set([...added, t]))
                        }}
                      >
                        <Plus size={12} /> Add
                      </Button>
                    )}
                  </div>
                ))}
              </div>
            </Card>
          )}

        </div>
      </div>
    </div>
  )
}

function Ribbon({ events, blocks, onPick }: { events: CalEvent[]; blocks: Block[]; onPick: (id: string) => void }) {
  const s = useStore((st) => st.state)!
  const span = (RIBBON_END - RIBBON_START) * 60
  const pos = (iso: string) => Math.max(0, Math.min(100, ((minutesOfDay(new Date(iso)) - RIBBON_START * 60) / span) * 100))
  const now = new Date()
  const nowPct = pos(now.toISOString())
  const rows: { key: string; id?: string; start: string; end: string; title: string; color: string; look: 'event' | 'block' | 'break' }[] = [
    ...events.map((e) => ({ key: e.id, id: `ev:${e.calendarId}:${e.id}`, start: e.start, end: e.end, title: e.title, color: calendarColor(s, e.calendarName) ?? '#94a3b8', look: 'event' as const })),
    ...blocks.map((b) => ({ key: b.id, id: b.id, start: b.start, end: b.end, title: blockTitle(b), color: b.kind === 'break' ? '#94a3b8' : categoryOf(s, b.category).color, look: b.kind === 'break' ? ('break' as const) : ('block' as const) }))
  ].sort((a, b) => a.start.localeCompare(b.start))

  const hours = Array.from({ length: RIBBON_END - RIBBON_START + 1 }, (_, i) => RIBBON_START + i)
  const hourPct = (h: number) => ((h - RIBBON_START) / (RIBBON_END - RIBBON_START)) * 100

  // Inner padded box (left/right 24px) so 07:00 and 23:00 sit inside the ribbon; items, hour lines,
  // the now-line and the labels all share its coordinates.
  return (
    <div>
      <div className="relative h-16 rounded-lg bg-sunken overflow-hidden">
        <div className="absolute inset-y-0 left-6 right-6">
          {hours.map((h) => (
            <div key={h} className="absolute top-0 bottom-0 w-px bg-line pointer-events-none" style={{ left: `${hourPct(h)}%` }} />
          ))}
          {rows.map((r) => {
            const left = pos(r.start)
            const width = Math.max(0.8, pos(r.end) - left)
            return (
              <button
                key={r.key}
                onClick={() => r.id && onPick(r.id)}
                title={`${r.start.slice(11, 16)}–${r.end.slice(11, 16)} ${r.title}`}
                className={cx('absolute rounded-md px-1.5 text-left overflow-hidden', r.look === 'event' ? 'top-1 h-6 border bg-panel' : 'top-8 h-7', r.look === 'break' && 'border border-dashed opacity-60')}
                style={{
                  left: `${left}%`,
                  width: `${width}%`,
                  background: r.look === 'event' ? undefined : r.color + (r.look === 'break' ? '1a' : '33'),
                  borderColor: r.color,
                  borderLeft: `3px solid ${r.color}`
                }}
              >
                <span className="text-[10.5px] font-medium whitespace-nowrap">{r.title}</span>
              </button>
            )
          })}
          {nowPct > 0 && nowPct < 100 && <div className="absolute top-0 bottom-0 w-px bg-danger pointer-events-none" style={{ left: `${nowPct}%` }} />}
        </div>
      </div>
      <div className="relative h-4 mt-1 mx-6">
        {hours
          .filter((h) => h % 2 === 0)
          .map((h) => (
            <span key={h} className="absolute text-[10px] text-faint -translate-x-1/2" style={{ left: `${hourPct(h)}%` }}>
              {fmtHM(h * 60)}
            </span>
          ))}
      </div>
      <div className="flex gap-4 mt-1 text-[10.5px] text-faint">
        <span>Top row: calendar events</span>
        <span>Bottom row: planned blocks and breaks</span>
      </div>
    </div>
  )
}

function Card({ title, icon, source, children }: { title: string; icon: ReactNode; source?: string; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-line bg-panel p-5 min-w-0">
      <div className="flex items-center gap-2 mb-4">
        <span className="grid place-items-center w-7 h-7 rounded-lg bg-accent-soft text-accent">{icon}</span>
        <h2 className="text-[14px] font-semibold flex-1 min-w-0 truncate">{title}</h2>
        {source && <span className="text-[10.5px] text-faint truncate max-w-[50%]" title={source}>{source}</span>}
      </div>
      {children}
    </section>
  )
}

function Stat({ icon, label, value, sub, tone, children }: { icon: ReactNode; label: string; value: string; sub?: string; tone?: 'warn'; children?: ReactNode }) {
  return (
    <div className="rounded-2xl border border-line bg-panel px-5 py-4 min-w-0">
      <div className="flex items-center gap-2 text-[12px] text-muted">
        <span className="grid place-items-center w-6 h-6 rounded-md bg-accent-soft text-accent">{icon}</span> {label}
      </div>
      <div className={cx('text-[22px] font-semibold mt-1 truncate', tone === 'warn' && 'text-warn')}>{value}</div>
      {sub && <div className="text-[12px] text-faint truncate">{sub}</div>}
      {children}
    </div>
  )
}

/** The Due card: overdue, today, next 7 days. Like the brief cards, only the first `limit` tasks show (overdue first), with a button for the rest. */
function DueLists({ overdue, today, week, limit }: { overdue: Task[]; today: Task[]; week: Task[]; limit: number }) {
  const [expanded, setExpanded] = useState(false)
  const total = overdue.length + today.length + week.length
  if (!total) return <div className="text-[12px] text-muted">No deadlines this week.</div>
  let left = expanded ? Infinity : limit
  const take = (list: Task[]) => {
    const shown = list.slice(0, Math.max(0, left))
    left -= shown.length
    return shown
  }
  const groups = [
    { title: 'Overdue', tasks: take(overdue), tone: 'danger' as const },
    { title: 'Today', tasks: take(today) },
    { title: 'Next 7 days', tasks: take(week) }
  ]
  return (
    <>
      {groups.map((g) => (
        <TaskList key={g.title} title={g.title} tasks={g.tasks} tone={g.tone} />
      ))}
      {total > limit && (
        <button onClick={() => setExpanded(!expanded)} className="text-[12px] font-medium text-accent hover:underline">
          {expanded ? 'Show less' : `Show ${total - limit} more`}
        </button>
      )}
    </>
  )
}

function TaskList({ title, tasks, tone }: { title: string; tasks: Task[]; tone?: 'danger' }) {
  const s = useStore((st) => st.state)!
  if (!tasks.length) return null
  return (
    <div className="mb-3">
      <div className={cx('text-[12px] mb-1', tone === 'danger' ? 'text-danger' : 'text-faint')}>{title}</div>
      {tasks.map((t) => (
        <div key={t.id} className="flex items-center gap-2 text-[13px] py-1">
          <Dot color={categoryOf(s, t.category).color} />
          <span className="truncate flex-1" dangerouslySetInnerHTML={{ __html: inlineMd(t.title) }} />
          <span className="text-[10.5px] text-faint whitespace-nowrap">{relDay(t.due!)}</span>
        </div>
      ))}
    </div>
  )
}

const HEADING = (line: string) => line.match(/^#{3,6}\s+(.+)/) ?? line.match(/^\s*\*\*([^*]+?):?\*\*:?\s*$/)
/** A line that starts a new point: a numbered item, a top-level bullet or a plain paragraph (not a heading, not a nested bullet). */
const STARTS_POINT = (line: string) => !HEADING(line) && !/^\s+[-*]\s/.test(line)

/**
 * Brief sections as tidy cards content: numbered items become ranked rows, "**Group**" lines become small headings, bullets and
 * checkboxes keep their nesting. Built as React nodes, so nothing the model writes can inject markup. With `limit`, only the
 * first points show (a point keeps its nested lines and the heading above it), with a button for the rest.
 */
function Md({ text, ranked, limit }: { text: string; ranked?: boolean; limit?: number }) {
  const [expanded, setExpanded] = useState(false)
  const lines = text.replace(/\r\n/g, '\n').split('\n').filter((l) => l.trim() && !/^\s*-{3,}\s*$/.test(l))
  const none = lines.length === 1 && /^(?:[-*]\s*)?none\.?$/i.test(lines[0].trim())
  if (none) return <p className="text-[12.5px] text-muted">Nothing here today.</p>
  const starts = lines.flatMap((l, i) => (STARTS_POINT(l) ? [i] : []))
  let cut = lines.length
  if (limit && starts.length > limit) {
    cut = starts[limit]
    while (cut > 0 && HEADING(lines[cut - 1])) cut--
  }
  const hidden = starts.length - (limit ?? starts.length)
  const shown = expanded ? lines : lines.slice(0, cut)
  return (
    <div className="text-[13px] leading-snug flex flex-col gap-1.5">
      {shown.map((line, i) => {
        const k = `l${i}`
        const h = HEADING(line)
        if (h) return <div key={k} className="text-[11px] uppercase tracking-wide font-semibold text-faint pt-2 first:pt-0">{inline(h[1], k)}</div>
        const n = line.match(/^\s*(\d+)[.)]\s+(.+)/)
        if (n) {
          // The number is the marker: a checkbox the model adds after it ("1. [ ] …") is dropped, a checked one strikes the item through.
          const cb = n[2].match(/^\[( |x|X)\]\s*(.*)$/)
          const body = cb ? cb[2] : n[2]
          const done = Boolean(cb && cb[1] !== ' ')
          return ranked !== false ? (
            <div key={k} className="flex items-start gap-3 rounded-xl border border-line/60 bg-bg px-3 py-2">
              <span className="shrink-0 w-5 h-5 rounded-full grid place-items-center text-[11px] font-semibold bg-accent-soft text-accent">{n[1]}</span>
              <span className={cx('min-w-0 break-words pt-px', done && 'text-muted line-through')}>{inline(body, k)}</span>
            </div>
          ) : (
            <div key={k} className="flex gap-2"><span className="text-faint tabular-nums">{n[1]}.</span><span className={cx('min-w-0 break-words', done && 'text-muted line-through')}>{inline(body, k)}</span></div>
          )
        }
        const b = line.match(/^(\s*)[-*]\s+(\[( |x|X)\]\s+)?(.+)/)
        if (b) {
          const done = b[3] && b[3] !== ' '
          const depth = Math.min(Math.floor(b[1].replace(/\t/g, '  ').length / 2), 3)
          return (
            <div key={k} className="flex items-start gap-2" style={{ paddingLeft: depth * 16 }}>
              {b[2] ? (
                <span className={cx('shrink-0 mt-[3px] w-3.5 h-3.5 rounded border grid place-items-center text-[9px]', done ? 'bg-accent border-accent text-white' : 'border-faint')}>{done ? '✓' : ''}</span>
              ) : (
                <span className="shrink-0 mt-[7px] w-1 h-1 rounded-full bg-faint" />
              )}
              <span className={cx('min-w-0 break-words', done && 'text-muted line-through')}>{inline(b[4], k)}</span>
            </div>
          )
        }
        return <p key={k} className="min-w-0 break-words">{inline(line.trim(), k)}</p>
      })}
      {hidden > 0 && (
        <button onClick={() => setExpanded(!expanded)} className="self-start mt-1 text-[12px] font-medium text-accent hover:underline">
          {expanded ? 'Show less' : `Show ${hidden} more`}
        </button>
      )}
    </div>
  )
}

function NoBrief({ running }: { running: boolean }) {
  return (
    <div className="text-[12px] text-muted">
      {running ? (
        <p>Reading your email (read-only)…</p>
      ) : (
        <>
          <p>No brief yet today. It's prepared automatically the first time you open the app each day (Claude Haiku, read-only: it can't send, draft or change anything).</p>
          <Button onClick={() => act(api.generateBrief())} className="mt-2">
            <Sparkles size={12} /> Prepare brief now
          </Button>
        </>
      )}
    </div>
  )
}
