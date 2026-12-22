import { dueDay, isOverdue } from '@shared/deadline'
import { addDays, isoDate } from '@shared/time'
import { focusKey } from '@shared/home'
import type { AppState as State } from '@shared/api'
import { STALE_MS, type HarnessLimit, type HarnessState, type LinkedRun, type RunsView } from '@shared/harness'

export const HEADING = (line: string) => line.match(/^#{3,6}\s+(.+)/) ?? line.match(/^\s*\*\*([^*]+?):?\*\*:?\s*$/)
/** A line that starts a new point: a numbered item, a top-level bullet or a plain paragraph (not a heading, not a nested bullet). */
export const STARTS_POINT = (line: string) => !HEADING(line) && !/^\s+[-*]\s/.test(line)

export function homeFocus(s: State, now: Date, body?: string) {
  const today = isoDate(now)
  const evening = now.getHours() >= 18
  const lines = (body ?? '').split('\n').filter((line) => line.trim() && !/^\s*-{3,}\s*$/.test(line))
  const priorities: string[] = []
  for (const line of lines) {
    if (STARTS_POINT(line)) {
      if (priorities.length === 3) break
      priorities.push(line)
    } else if (priorities.length && !HEADING(line)) {
      priorities[priorities.length - 1] += '\n' + line
    }
  }
  const doneTitles = new Set(s.vault.tasks.filter((task) => task.done).map((task) => focusKey(task.title)))
  const completed = priorities.filter((line) => /^\s*(?:\d+[.)]|[-*])?\s*\[[xX]\]/.test(line) || doneTitles.has(focusKey(line.split('\n')[0])))
  const visiblePriorities = evening ? priorities.filter((line) => !completed.includes(line)) : priorities
  const titlesIn = (line: string) => [focusKey(line.split('\n')[0]), ...Array.from(line.matchAll(/["“]([^"”]+)["”]/g), (match) => focusKey(match[1]))]
  const focusTitles = new Set(priorities.flatMap(titlesIn))
  const cutoff = isoDate(addDays(now, -s.vault.preferences.staleOverdueDays))
  const deadlines = s.vault.tasks.filter((task) => !task.done && !s.newTaskIds.includes(task.id) && task.due && !task.dueFromParent &&
    (dueDay(task) === today || (dueDay(task) >= cutoff && isOverdue(task))))
  const due = deadlines.filter((task) => !focusTitles.has(focusKey(task.title)))
  const focusDeadlines = new Map(priorities.flatMap((line) => {
    const matched = deadlines.filter((task) => titlesIn(line).includes(focusKey(task.title)))
    return matched.length ? [[focusKey(line.split('\n')[0]), matched.some((task) => isOverdue(task)) ? 'Overdue' : 'Due today'] as const] : []
  }))

  return { priorities, completed, visiblePriorities, due, focusDeadlines }
}

type EventSlot = { eventId?: string; start: string }

export function homeEvents(s: State, now: Date, { current, next }: { current?: EventSlot; next?: EventSlot }) {
  const today = isoDate(now)
  const showNow = s.home.some((row) => row.kind === 'now')
  const backing = new Set(s.plan.blocks.flatMap((block) => block.eventId ? [block.eventId] : []))
  const hidden = new Set([...(s.settings.hiddenCalendars ?? []), ...s.vault.preferences.ignoreCalendars])
  const events = s.events.filter((event) => !event.plannerBlockId && !backing.has(event.id) && !hidden.has(event.calendarName) &&
    (event.start.slice(0, 10) === today || (event.start.slice(0, 10) < today && new Date(event.end) > now)))
    .sort((a, b) => a.start.localeCompare(b.start))
  const earlier = events.filter((event) => new Date(event.end) <= now)
  const upcoming = events.filter((event) => new Date(event.end) > now &&
    (!showNow || ![current, next].some((slot) => event.id === slot?.eventId && event.start === slot.start))).slice(0, 3)
  return { showNow, events, earlier, upcoming }
}

const STATE_LABELS: Record<HarnessState, string> = {
  idle: 'Idle', queued: 'Queued', running: 'Running', waiting_for_you: 'Waiting for you', done: 'Done', failed: 'Failed', stopped: 'Stopped', unknown: 'Unknown'
}
const LIMITS: Record<HarnessLimit, string> = { unsupported_version: 'unsupported version', malformed_data: 'unreadable data', unavailable: 'not reachable' }

// Loading and absent mean there is no harness to speak of; so does a view without a link.
const connected = (view?: RunsView | null): view is RunsView => !!view && (view.connection === 'ok' || view.connection === 'limited') && view.links.length > 0

/** Linked runs the harness says are waiting for the user, one per thread. */
function waitingLinks(view?: RunsView | null): LinkedRun[] {
  if (!connected(view)) return []
  return view.links.filter((link, i, all) => link.run?.state === 'waiting_for_you' && all.findIndex((other) => other.threadId === link.threadId) === i)
}

/** Home's linked agent runs, or null when the section is hidden. Titles are outside text: show them as plain text. */
export function homeRuns(s: State, now: Date) {
  const view = s.runs
  if (!connected(view)) return null
  const row = (link: LinkedRun) => ({
    key: `${link.taskId}\n${link.threadId}`,
    task: s.vault.tasks.find((task) => task.id === link.taskId)?.title ?? 'Linked task not found',
    run: link.run?.title,
    state: link.run ? (link.run.state === 'unknown' && link.run.providerState ? `Unknown (${link.run.providerState})` : STATE_LABELS[link.run.state])
      : link.missing ? 'Not in the list' : 'Not read yet',
    waiting: link.run?.state === 'waiting_for_you'
  })
  return {
    rows: view.links.map(row),
    waiting: waitingLinks(view).map(row),
    asOf: view.asOf,
    // The view's flag is from when state was last pushed; it ages on screen too.
    stale: view.stale || (!!view.asOf && now.getTime() - Date.parse(view.asOf) > STALE_MS),
    problem: view.connection === 'limited' ? `Agent runs can't be read: ${LIMITS[view.reason ?? 'unavailable']}.` : undefined
  }
}

export function homeReviewCount(s: State, suggestions: number, mail: number, bundles: number) {
  return waitingLinks(s.runs).length + s.feed.proposals.length + suggestions + s.agents.filter((run) => run.wrapUp).length +
    s.feed.results.reduce((count, result) => count + new Set(result.tasks).size, 0) + mail + bundles
}
