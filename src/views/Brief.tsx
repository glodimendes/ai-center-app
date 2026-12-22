import { homeFocus, homeEvents, homeReviewCount, homeRuns, HEADING, STARTS_POINT } from '@/lib/homeReview'
import { isOverdue } from '@shared/deadline'
import { useEffect, useRef, useState } from 'react'
import { Bot, LayoutList } from 'lucide-react'
import type { BriefData } from '@shared/types'
import { isoDate } from '@shared/time'
import { isAppOnlyLog } from '@shared/record'
import { sourceKey, briefSuggestions, focusKey } from '@shared/home'
import { assistantSettings, hhmm } from '@shared/schedule'
import { api } from '@/lib/api'
import { act, useStore } from '@/store/app'
import { blockMinutes, logFor, pinFromBlock } from '@/lib/plan'
import { greetingFor } from '@/lib/greeting'
import { inline, Markdown } from '@/lib/markdown'
import { cx } from '@/lib/util'
import { Button, Header, MoreMenu } from '@/components/ui'
import { AgentPanel } from '@/components/AgentPanel'
import { MissedButton, RateBar } from '@/components/Rate'
import { ProposedTask, ResultSuggestion, ResultUpdate } from '@/components/Feed'
import { homeSlots, NowNext } from '@/components/NowNext'
import { SetupChecklist, SetupNotice, checklistSteps, useOpenSettings } from '@/components/SetupPanel'
import { CleanupNotice } from '@/components/CleanupDialog'
import { HomeRow, reviewTime } from '@/components/HomeRow'
import { CalendarBundles } from '@/components/CalendarBundles'
import { MailDrafts } from '@/components/MailDrafts'
import { useNow } from '@/components/Timer'
import { HomeRuns, WaitingRuns } from '@/components/HomeRuns'

const panel = 'rounded-xl border border-line bg-panel px-4 py-3 shadow-sm text-[13px]'
const groupTitle = 'text-xs font-semibold text-muted uppercase tracking-wide'

export function Brief({ onReviewCount, onOpenChat }: { onReviewCount: (count: number) => void; onOpenChat: () => void }) {
  const s = useStore((st) => st.state)!
  const { openCalendar, selectBlock, openDoc, go } = useStore()
  const openSettings = useOpenSettings()
  const now = useNow()
  const today = isoDate(now)
  const evening = now.getHours() >= 18
  const [brief, setBrief] = useState<BriefData | null>(null)
  const [added, setAdded] = useState<Set<string>>(new Set())
  const [adding, setAdding] = useState(false)
  const [mailCount, setMailCount] = useState(0)
  const [bundleCount, setBundleCount] = useState(0)
  const [runsOpen, setRunsOpen] = useState(false)

  useEffect(() => {
    let current = true
    void act(api.getBrief(today)).then((data) => { if (current && data) setBrief(data) })
    return () => { current = false }
  }, [today, s])

  const sections = (brief?.date === today ? brief.codex?.sections : null) ?? []
  const focusConfig = s.home.find((row) => row.kind === 'brief' && /priorit/i.test(row.match))
  const focus = sections.find((section) => section.title.toLowerCase().includes(focusConfig?.kind === 'brief' ? focusConfig.match : 'priorit'))
  const { priorities, completed, visiblePriorities, due, focusDeadlines } = homeFocus(s, now, focus?.body)
  const toLog = evening ? s.plan.blocks.filter((block) => block.start.slice(0, 10) === today &&
    block.kind !== 'break' && !isAppOnlyLog(block.id) && new Date(block.end) <= now && !logFor(s, block)) : []
  const { showNow, events, earlier, upcoming } = homeEvents(s, now, homeSlots(s, now))
  const calendarReady = s.calendar.connected && !s.calendar.error

  const inboxTitles = new Set(s.vault.tasks.filter((task) => task.section.at(-1)?.toUpperCase() === 'TEMPORARY INBOX')
    .map((task) => focusKey(task.title)))
  const suggestions = briefSuggestions(sections).filter((text) => !added.has(`${today}:${text}`) && !inboxTitles.has(focusKey(text)))
  const wraps = s.agents.filter((run) => run.wrapUp)
  const linked = new Map(s.feed.results.map((result) => [result.path, result]))
  const related = new Set(s.feed.proposals.flatMap((proposal) => proposal.link && linked.has(proposal.link) ? [proposal.link] : []))
  const followUps = s.feed.results.flatMap((result) => [...new Set(result.tasks)].map((text) => ({ result, text })))
  const count = homeReviewCount(s, suggestions.length, mailCount, bundleCount)
  const runs = homeRuns(s, now)
  const review = useRef<HTMLElement>(null)
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target
      if (!(target instanceof HTMLElement) || event.metaKey || event.ctrlKey || event.altKey ||
        target.closest('input, textarea, select, button, [contenteditable], [role="dialog"]') ||
        review.current?.closest('[hidden]')) return
      const rows = Array.from(review.current?.querySelectorAll<HTMLElement>('details[data-review-row] > summary') ?? [])
      const index = rows.indexOf(target)
      if ((event.key === 'j' || event.key === 'k') && rows.length) {
        event.preventDefault()
        rows[Math.max(0, Math.min(rows.length - 1, index + (event.key === 'j' ? 1 : -1)))].focus()
      } else if (event.key === 'x' && index >= 0) {
        const dismiss = target.parentElement?.querySelector<HTMLButtonElement>('[data-review-dismiss]')
        if (!dismiss || dismiss.disabled) return
        event.preventDefault()
        const neighbor = rows[index + 1] ?? rows[index - 1]
        neighbor?.focus()
        dismiss.click()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  useEffect(() => { onReviewCount(count) }, [count, onReviewCount])
  const displayed = new Set<string>()
  const updates = s.home.flatMap((row, index) => {
    if (row.kind === 'brief') {
      const section = sections.find((item) => item.title.toLowerCase().includes(row.match))
      if (!section || section === focus || /temporary inbox/i.test(section.title) || !section.body.trim()) return []
      return [<HomeRow key={index} title={row.title ?? section.title} meta={`Daily brief · ${today}`} action="Show">
        <Md text={section.body} limit={4} />
        <RateBar kind="brief" refKey={`brief:${today}:${section.title}`} />
      </HomeRow>]
    }
    if (row.kind !== 'source') return []
    return s.feed.results.filter((result) => !related.has(result.path) && !displayed.has(result.path) && sourceKey(result.source) === sourceKey(row.source))
      .map((result) => {
        displayed.add(result.path)
        return <ResultUpdate key={result.path} result={result} title={row.title} />
      })
  })
  // Outside sources without a custom row still have a place in Updates.
  for (const result of s.feed.results) {
    if (!related.has(result.path) && !displayed.has(result.path)) updates.push(<ResultUpdate key={result.path} result={result} />)
  }

  const editLayout = () => void act(api.openHomeLayout()).then((path) => path && openDoc(path))
  const schedule = assistantSettings(s.settings.assistantSchedule)
  const morning = schedule.slots.morning
  const setupLeft = checklistSteps(s, openSettings, go).filter((step) => !step.done).length
  const eventRow = (event: (typeof events)[number]) => (
    <li key={`${event.id}:${event.start}`} className="flex gap-3 py-1">
      <span className="w-14 shrink-0 tabular-nums text-muted">{event.allDay ? 'All day' : event.start.slice(11, 16)}</span>
      <span className="min-w-0 break-words">{event.title}</span>
    </li>
  )

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      <Header title={greetingFor(now, today)} sub={now.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}>
        <MissedButton />
        <MoreMenu items={[
          { label: 'Assistant runs', icon: <Bot size={14} />, onClick: () => {
            setRunsOpen(true)
            document.getElementById('home-review')?.scrollIntoView({ block: 'nearest' })
          } },
          { label: 'Edit the Home layout', icon: <LayoutList size={14} />, onClick: editLayout }
        ]} />
      </Header>
      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="mx-auto max-w-[760px] px-4 py-5 flex flex-col gap-4">
          {showNow && <NowNext />}
          <section className={panel}>
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold">Today</h2>
              <button className="text-accent hover:underline" onClick={() => openCalendar(today, 'day')}>Open calendar →</button>
            </div>
            <div className="mt-3 space-y-3">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h3 className={groupTitle}>{focusConfig?.kind === 'brief' ? focusConfig.title ?? 'Focus' : 'Focus'}</h3>
                  {focus && <RateBar kind="brief" refKey={`brief:${today}:${focus.title}`} />}
                </div>
                {visiblePriorities.length > 0 ? <Md text={visiblePriorities.join('\n')} labels={focusDeadlines} rank /> :
                  !priorities.length && <p className="mt-1 text-muted">{sections.length ? 'No priorities in the brief.' :
                    morning.enabled && !schedule.paused && hhmm(now) < morning.time
                      ? `Up to three priorities arrive with the morning brief at ${morning.time}.` : 'Waiting for the morning brief.'}</p>}
                {evening && completed.length > 0 && <details className="mt-1 text-muted">
                  <summary className="cursor-pointer">{completed.length} of {priorities.length} done</summary>
                  <Md text={completed.join('\n')} />
                </details>}
                {focus && brief?.codex && focus.body.split('\n').filter((line) => line.trim() && STARTS_POINT(line)).length > 3 &&
                  <button className="mt-1 text-accent hover:underline" onClick={() => openDoc(brief.codex!.path)}>Open full brief</button>}
              </div>
              {toLog.length > 0 && <div>
                <h3 className={groupTitle}>Left to log</h3>
                {toLog.map((block) => (
                  <div key={block.id} className="flex flex-wrap items-center gap-2 py-1">
                    <span className="text-muted tabular-nums">{block.start.slice(11, 16)}–{block.end.slice(11, 16)}</span>
                    <span className="flex-1 min-w-24 break-words">{block.title}</span>
                    <Button onClick={() => void act(api.logBlock({
                      blockId: block.id, date: today, category: block.category, title: block.title, start: block.start,
                      plannedMin: blockMinutes(block), actualMin: blockMinutes(block), status: 'done',
                      taskIds: block.chunks.map((chunk) => chunk.taskId)
                    }, block.kind === 'container' ? undefined : pinFromBlock(block, block.start, block.end)), `Logged ${block.title}`)}>Log as planned</Button>
                    <Button kind="ghost" onClick={() => { openCalendar(today, 'day'); selectBlock(block.id) }}>Adjust</Button>
                  </div>
                ))}
              </div>}
              {due.length > 0 && <div>
                <h3 className={groupTitle}>Due</h3>
                {due.map((task) => <div key={task.id} className="flex items-center gap-2 py-1">
                  <button onClick={() => go('tasks')} className="flex-1 min-w-0 break-words text-left hover:underline">{inline(task.title, task.id)}</button>
                  <span className={isOverdue(task) ? 'text-danger' : 'text-muted'}>{isOverdue(task) ? 'Overdue' : 'Today'}</span>
                  <Button kind="ghost" onClick={() => act(api.completeTask(task.id))}>Done</Button>
                </div>)}
              </div>}
              <div>
                <h3 className={groupTitle}>Coming up</h3>
                {!calendarReady && <p className="mt-1 text-muted">Calendar unavailable. <button className="text-accent hover:underline" onClick={() => openSettings('calendar')}>Calendar settings</button></p>}
                {upcoming.length > 0 && <ul>{upcoming.map(eventRow)}</ul>}
                {earlier.length > 0 && <details className="mt-1 text-muted">
                  <summary className="cursor-pointer">{earlier.length} earlier today</summary>
                  <ul>{earlier.map(eventRow)}</ul>
                </details>}
                {calendarReady && !events.length && <p className="mt-1 text-muted">Nothing scheduled today.</p>}
                {calendarReady && events.length > 0 && !upcoming.length && !earlier.length && <p className="mt-1 text-muted">Nothing else scheduled today.</p>}
              </div>
            </div>
          </section>
          <section className={panel} id="home-review" ref={review}>
            <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <h2 className="text-sm font-semibold">Needs your review {count > 0 && <span className="text-muted">· {count}</span>}</h2>
              <AgentPanel now={now} expanded={runsOpen} onToggle={setRunsOpen} />
            </div>
            {!count && <p className="text-muted">Nothing to review.</p>}
            {wraps.map((run) => <HomeRow key={run.id} kind="Wrap-up" title="Evening wrap-up" action="Review wrap-up"
              initialOpen={evening && isoDate(new Date(run.startedAt)) === today} meta={`Assistant · ${reviewTime(run.startedAt)}`}>
              <Markdown text={run.wrapUp?.text ?? ''} onOpenDoc={openDoc} />
              <Button onClick={() => void act(api.saveAssistantWrapUp(run.id))}>Save wrap-up</Button>
              <Button onClick={() => void act(api.dismissAssistantWrapUp(run.id))}>Dismiss wrap-up</Button>
            </HomeRow>)}
            {runs && <WaitingRuns runs={runs} />}
            {s.feed.proposals.map((proposal) => <ProposedTask key={proposal.id} proposal={proposal} result={linked.get(proposal.link ?? '')} />)}
            {suggestions.map((text) => <HomeRow key={`${today}:${text}`} kind="Inbox" title={inline(text, text)} meta={`Daily brief · ${today}`} action="Review">
              <p className="text-muted">Add to TEMPORARY INBOX</p>
              <Button disabled={adding} onClick={async () => {
                setAdding(true)
                const saved = await act(api.addTask(['TEMPORARY INBOX'], text.replace(/\*\*/g, '')).then(() => true))
                if (saved) setAdded((previous) => new Set([...previous, `${today}:${text}`]))
                setAdding(false)
              }}>Add</Button>
            </HomeRow>)}
            {followUps.map(({ result, text }) => <ResultSuggestion key={`${result.path}:${text}`} result={result} text={text} />)}
            <MailDrafts refresh={s.agents} account={s.gmail.account} onCount={setMailCount} />
            <CalendarBundles refresh={s.agents} onCount={setBundleCount} />
          </section>
          {runs && <HomeRuns runs={runs} className={panel} />}
          {updates.length > 0 && <details className={panel}>
            <summary className="cursor-pointer font-semibold">Updates <span className="font-normal text-muted">· {updates.length}</span></summary>
            <div className="mt-2">{updates}</div>
          </details>}
          <footer className="space-y-2 text-xs text-muted">
            {setupLeft > 0 && !s.settings.checklistDismissed && <details>
              <summary className="cursor-pointer">Setup check · {setupLeft} remaining</summary>
              <div className="mt-2"><SetupChecklist /></div>
            </details>}
            <SetupNotice />
            <CleanupNotice />
            <button className="text-accent hover:underline" onClick={editLayout}>Edit the Home layout</button>
          </footer>
        </div>
      </div>
      <div className="border-t border-line bg-panel px-4 py-2">
        <button aria-haspopup="dialog" onClick={onOpenChat} className="mx-auto block w-full max-w-[728px] rounded-md bg-sunken px-3 py-2 text-left text-sm text-muted">Ask assistant</button>
      </div>
    </div>
  )
}

/**
 * Brief sections as tidy cards content: numbered items become ranked rows, "**Group**" lines become small headings, bullets and
 * checkboxes keep their nesting. Built as React nodes, so nothing the model writes can inject markup. With `limit`, only the
 * first points show (a point keeps its nested lines and the heading above it), with a button for the rest.
 */
function Md({ text, labels, limit, rank }: { text: string; labels?: Map<string, string>; limit?: number; rank?: boolean }) {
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
        const label = labels?.get(focusKey(line))
        const dueLabel = label && <span className={cx('ml-auto shrink-0 text-xs', label === 'Overdue' ? 'text-danger' : 'text-muted')}>{label}</span>
        const h = HEADING(line)
        if (h) return <div key={k} className="text-[11px] uppercase tracking-wide font-semibold text-faint pt-2 first:pt-0">{inline(h[1], k)}</div>
        const n = (rank && STARTS_POINT(line) ? `${shown.slice(0, i + 1).filter(STARTS_POINT).length}. ${line.replace(/^\s*(?:\d+[.)]|[-*])\s+/, '')}` : line).match(/^\s*(\d+)[.)]\s+(.+)/)
        if (n) {
          // The number is the marker: a checkbox the model adds after it ("1. [ ] …") is dropped, a checked one strikes the item through.
          const cb = n[2].match(/^\[( |x|X)\]\s*(.*)$/)
          const body = cb ? cb[2] : n[2]
          const done = Boolean(cb && cb[1] !== ' ')
          return (
            <div key={k} className="flex items-start gap-3 rounded-xl border border-line/60 bg-bg px-3 py-2">
              <span className="shrink-0 w-5 h-5 rounded-full grid place-items-center text-[11px] font-semibold bg-accent-soft text-accent">{n[1]}</span>
              <span className={cx('min-w-0 break-words pt-px', done && 'text-muted line-through')}>{inline(body, k)}</span>
              {dueLabel}
            </div>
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
              {dueLabel}
            </div>
          )
        }
        return <p key={k} className="flex gap-2 min-w-0 break-words">{inline(line.trim(), k)}{dueLabel}</p>
      })}
      {hidden > 0 && (
        <button onClick={() => setExpanded(!expanded)} className="self-start mt-1 text-[12px] font-medium text-accent hover:underline">
          {expanded ? 'Show less' : `Show ${hidden} more`}
        </button>
      )}
    </div>
  )
}
