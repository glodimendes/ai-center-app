import { NO_AREA } from '@shared/categories'
import { dueDay, isOverdue } from '@shared/deadline'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { AlertTriangle, Inbox, LayoutList, Loader2, Mail, Plus, RefreshCw, Sparkles } from 'lucide-react'
import type { BriefData } from '@shared/types'
import { addDays, fmtDuration, isoDate } from '@shared/time'
import { isAppOnlyLog } from '@shared/record'
import { sourceKey, type HomeSection } from '@shared/home'
import { api } from '@/lib/api'
import { act, useStore } from '@/store/app'
import { blockMinutes, logFor } from '@/lib/plan'
import { greetingFor } from '@/lib/greeting'
import { inline } from '@/lib/markdown'
import { cx, inlineMd } from '@/lib/util'
import { Button, Header, MoreMenu } from '@/components/ui'
import { Feed } from '@/components/Feed'
import { NowNext } from '@/components/NowNext'
import { SetupChecklist, SetupNotice } from '@/components/SetupPanel'

/** Home: what needs a decision, then what the day's brief says. */
export function Brief() {
  const s = useStore((st) => st.state)!
  const { openCalendar, selectBlock, openDoc } = useStore()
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

  const trainingKey = s.vault.preferences.training.category
  const work = items.blocks.filter((b) => b.kind !== 'break' && !isAppOnlyLog(b.id) && b.category !== trainingKey && b.category !== NO_AREA)
  const plannedMin = work.reduce((a, b) => a + blockMinutes(b), 0)
  const busyMin = items.events.reduce((a, e) => a + (new Date(e.end).getTime() - new Date(e.start).getTime()) / 60000, 0)
  const training = items.blocks.filter((b) => b.category === trainingKey)
  const toLog = s.plan.blocks.filter((b) => b.start.slice(0, 10) === today && b.kind !== 'break' && new Date(b.end) < new Date() && !logFor(s, b))

  const weekEnd = isoDate(addDays(new Date(), 7))
  const open = s.vault.tasks.filter((t) => !t.done && t.due && !t.dueFromParent)
  const staleCutoff = isoDate(addDays(new Date(), -s.vault.preferences.staleOverdueDays))
  const staleIds = new Set(open.filter((t) => dueDay(t) < staleCutoff).map((t) => t.id))
  const overdue = open.filter((t) => isOverdue(t) && !staleIds.has(t.id))
  const dueToday = open.filter((t) => dueDay(t) === today && !isOverdue(t))
  const dueWeek = open.filter((t) => dueDay(t) > today && dueDay(t) <= weekEnd)

  const claimed = new Set(s.home.flatMap((x) => (x.kind === 'source' ? [sourceKey(x.source)] : [])))
  const briefSection = (match: string) => brief?.codex?.sections.find((x) => x.title.toLowerCase().includes(match))

  /** One section of the layout; null when there is nothing to show for it. `wide` takes a full row. */
  const render = (x: HomeSection, key: string): { wide: boolean; node: ReactNode } | null => {
    if (x.kind === 'now') return { wide: true, node: <NowNext key={key} /> }
    if (x.kind === 'triage') return { wide: true, node: <Feed key={key} due={[...overdue, ...dueToday].filter((t) => !s.newTaskIds.includes(t.id))} results={s.feed.results.filter((r) => !claimed.has(sourceKey(r.source)))} /> }
    if (x.kind === 'source') {
      const results = s.feed.results.filter((r) => sourceKey(r.source) === sourceKey(x.source))
      return results.length ? { wide: false, node: <Feed key={key} card={x.title ?? x.source} results={results} /> } : null
    }
    const section = briefSection(x.match)
    if (!section) return null
    if (!/temporary inbox/i.test(section.title))
      return {
        wide: false,
        node: (
          <Card key={key} title={x.title ?? section.title} icon={/email/i.test(section.title) ? <Mail size={14} /> : <Sparkles size={14} />} source="Brief">
            <Md text={section.body} limit={4} />
          </Card>
        )
      }
    const suggestions = section.body
      .split('\n')
      .map((l) => l.match(/^\s*[-*]\s+(?:\[ \]\s*)?(.+)$/)?.[1]?.trim())
      .filter((t): t is string => Boolean(t) && !/^none\.?$/i.test(t!))
    if (!suggestions.length) return null
    return {
      wide: true,
      node: (
        <Card key={key} title={x.title ?? 'Suggested for TEMPORARY INBOX'} icon={<Inbox size={14} />} source="Nothing is added until you click">
          <div className="flex flex-col gap-1.5">
            {suggestions.map((t) => (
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
      )
    }
  }
  // Narrow cards that follow each other share a two-column row.
  const rows: ReactNode[] = []
  let pair: ReactNode[] = []
  const flush = () => {
    if (pair.length)
      rows.push(
        <div key={`row${rows.length}`} className="grid grid-cols-2 @max-3xl:grid-cols-1 gap-6 [&>:last-child:nth-child(odd)]:col-span-full">
          {pair}
        </div>
      )
    pair = []
  }
  s.home.forEach((x, i) => {
    const r = render(x, `home${i}`)
    if (!r) return
    if (!r.wide) return void pair.push(r.node)
    flush()
    rows.push(r.node)
  })
  flush()
  const summary = [
    `${fmtDuration(plannedMin)} planned`,
    items.events.length ? `first event ${items.events.map((e) => e.start).sort()[0].slice(11, 16)} (${fmtDuration(busyMin)} in meetings or classes)` : 'no fixed events',
    ...(training.length ? [`training ${training.map((b) => b.start.slice(11, 16)).join(', ')}`] : []),
    `${dueWeek.length} due this week`
  ]

  const greeting = greetingFor(new Date(), today)

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      <Header title={greeting} sub={new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}>
        <Button kind="ghost" disabled={s.brief.running} onClick={() => act(api.generateBrief())} label="Run daily brief" title="Run the daily brief now (Claude Haiku, read-only)">
          {s.brief.running ? <Loader2 size={13} className="animate-spin" /> : <RefreshCw size={13} />}
        </Button>
        {toLog.length > 0 && (
          <Button kind="ghost" onClick={() => (openCalendar(today, 'day'), selectBlock(toLog[0].id))} className="text-accent" title="Blocks from today that have ended and aren't logged yet">
            {toLog.length} block{toLog.length > 1 ? 's' : ''} to log
          </Button>
        )}
        <MoreMenu items={[{ label: 'Edit the Home layout', icon: <LayoutList size={14} />, onClick: () => void act(api.openHomeLayout()).then((path) => path && openDoc(path)) }]} />
        <Button onClick={() => openCalendar(today, 'day')}>Open calendar</Button>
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
          <div className="text-[13px] text-muted">{summary.join(' · ')}</div>
          {rows}
        </div>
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
