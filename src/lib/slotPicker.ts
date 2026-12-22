// The new-slot form's task picker and its "what is still missing" list. Pure, so tests can drive them.
import { calendarTarget } from '@shared/calendar-targets'
import type { CalendarInfo, Task } from '@shared/types'

const RANK = { urgent: 0, high: 1, medium: 2, low: 3 }

/**
 * Open tasks to offer for a slot: those without open subtasks, matching the search and the area.
 * The ones that fit the slot's length come first, then by deadline and priority.
 */
export function slotCandidates(tasks: Task[], o: { query: string; area?: string; minutes: number; taken: string[] }): Task[] {
  const open = new Set(tasks.filter((t) => !t.done).map((t) => t.id))
  const q = o.query.trim().toLowerCase()
  const fits = (t: Task) => (!t.estimateMin || t.estimateMin <= o.minutes ? 0 : 1)
  return tasks
    .filter((t) => !t.done && !t.childIds.some((id) => open.has(id)) && !o.taken.includes(t.id))
    .filter((t) => !o.area || t.category === o.area)
    .filter((t) => !q || t.title.toLowerCase().includes(q) || t.section.join(' ').toLowerCase().includes(q))
    .sort((a, b) => fits(a) - fits(b) || (a.due ?? '9999').localeCompare(b.due ?? '9999') || RANK[a.priority] - RANK[b.priority])
}

export interface SlotFields {
  kind: 'event' | 'block' | 'log'
  day: string
  lastDay: string
  allDay: boolean
  from: string
  to: string
  title: string
  calendarId: string
  /** A timer that ran past midnight: its end time is before its start. */
  overnight: boolean
}

/** What has to be filled in before the form can be saved. */
export function slotProblems(f: SlotFields): string[] {
  const out: string[] = []
  const whole = f.kind === 'event' && f.allDay
  if (f.kind === 'event' && !f.title.trim()) out.push('Add a title')
  if (f.kind === 'event' && !f.calendarId) out.push('Choose a calendar')
  if (!f.day) out.push('Choose a date')
  else if (whole && f.lastDay < f.day) out.push('The last day is before the first')
  if (whole) return out
  if (!f.from || !f.to) out.push('Set start and end')
  else if (!(f.kind === 'log' && f.overnight) && f.to <= f.from) out.push('End must be after start')
  return out
}

const UNUSABLE = { missing: 'was not found', protected: 'is protected', readonly: 'is read-only' }

/** Where a time block will end up, said before it is saved. `localOnly`: the calendar won't take it. */
export function blockDestination(o: { name: string; calendars: CalendarInfo[]; protectedNames: string[]; connected: boolean; manual: boolean }): { text: string; localOnly?: boolean } {
  if (!o.connected) return { text: 'Kept in the app until a calendar is connected.' }
  const { reason } = calendarTarget(o.name, o.calendars, o.protectedNames)
  if (reason) return { localOnly: true, text: `Kept in the app only: your ${o.name} calendar ${UNUSABLE[reason]}. Choose another calendar to write it there.` }
  return { text: o.manual ? `Goes to your ${o.name} calendar now, as a time block. You can move it later.` : `Goes to your ${o.name} calendar at the next Sync, as a time block.` }
}
