// The end-of-day wrap-up in the user's own words: the prompt, and what of the answer is kept.
import type { WrapEntry, WrapProposal } from '@shared/api'
import { NO_AREA } from '@shared/categories'
import type { Preferences, Task } from '@shared/types'
import { isoDate, localISO, parseDate, toHM } from '@shared/time'

const HM = /^([01]\d|2[0-3]):[0-5]\d$/

export interface Taken {
  title: string
  start: string
  end: string
}

const span = (s: Taken) => `${s.start.slice(11, 16)}–${s.end.slice(11, 16)} ${s.title}`

export function wrapPrompt(text: string, prefs: Preferences, now: Date, day: { planned: Taken[]; logged: Taken[] }, tasks: Task[]): string {
  const label = (key: string) => prefs.categories.find((c) => c.key === key)?.label ?? 'No area'
  return [
    "Turn the user's account of their day into time entries. Only record what they say they did; never invent work.",
    'Take times from what they say. When they give none, use the matching planned item; failing that, a free stretch earlier today with a modest length.',
    'Entries never overlap each other or time already logged, and never end after the current time.',
    `Now: ${localISO(now).slice(0, 16).replace('T', ' ')}`,
    `Planned today: ${day.planned.map(span).join('; ') || 'nothing'}`,
    `Already logged today: ${day.logged.map(span).join('; ') || 'nothing'}`,
    `Areas (use the key): ${prefs.categories.filter((c) => c.key !== 'other').map((c) => `${c.key} = ${c.label}`).join('; ')}`,
    `Open tasks:\n${tasks.map((t, i) => `${i + 1}. ${t.title} [${label(t.category)} › ${t.section.join(' › ')}]`).join('\n') || 'none'}`,
    `Account: """${text}"""`,
    'Answer with JSON only: {"entries": [{"from": "HH:MM", "minutes": <number>, "title": "<short, in the user\'s language>", "task": <task number, only when clearly that task>, "area": "<area key, optional>", "finished": <true only when they say the task is done>}]}'
  ].join('\n')
}

/** Keeps the entries that fit today: real times that have passed, no overlaps, known tasks and areas. */
export function sanitizeWrap(raw: unknown, prefs: Preferences, now: Date, logged: Taken[], tasks: Task[]): WrapProposal {
  const list = (raw as { entries?: unknown } | null)?.entries
  const today = isoDate(now)
  const taken = logged.map((l) => ({ s: new Date(l.start).getTime(), e: new Date(l.end).getTime() }))
  const entries: WrapEntry[] = []
  const dropped: string[] = []
  const rows = (Array.isArray(list) ? list : []) as Record<string, unknown>[]
  for (const r of [...rows].sort((a, b) => String(a?.from).localeCompare(String(b?.from)))) {
    const task = Number.isInteger(r?.task) ? tasks[(r.task as number) - 1] : undefined
    const title = String(r?.title ?? '').trim().slice(0, 150) || task?.title.replace(/\*\*|`/g, '') || ''
    const from = String(r?.from ?? '')
    const minutes = Math.round(Number(r?.minutes))
    if (!title) continue
    if (!HM.test(from) || !(minutes >= 1 && minutes <= 720)) {
      dropped.push(`${title}: no usable time`)
      continue
    }
    const begin = parseDate(today)
    begin.setMinutes(toHM(from))
    const s = begin.getTime()
    const e = Math.min(s + minutes * 60_000, Math.floor(now.getTime() / 60_000) * 60_000)
    if (e - s < 60_000) {
      dropped.push(`${title} at ${from}: that time hasn't passed yet`)
      continue
    }
    if (taken.some((t) => s < t.e && t.s < e)) {
      dropped.push(`${title} at ${from}: overlaps time already logged`)
      continue
    }
    taken.push({ s, e })
    const category = prefs.categories.some((c) => c.key === r.area) ? String(r.area) : (task?.category ?? NO_AREA)
    entries.push({ start: localISO(begin), end: localISO(new Date(e)), title, category: task?.category ?? category, taskIds: task ? [task.id] : [], finished: Boolean(task) && !task!.perWeek && r.finished === true })
  }
  return { entries, dropped }
}
