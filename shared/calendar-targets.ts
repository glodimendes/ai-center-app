// Which calendar a time block may be written to. Shared so the form promises only what Sync will do.
import type { CalendarInfo } from './types'

export const protectedCalendar = (name: string, names: string[]) => names.some((p) => name.toLowerCase().startsWith(p.toLowerCase()))

export type CalendarTarget = { calendar: CalendarInfo; reason?: never } | { calendar?: never; reason: 'missing' | 'protected' | 'readonly' }

export function calendarTarget(name: string, calendars: CalendarInfo[], protectedNames: string[]): CalendarTarget {
  // The last of two same-named calendars wins.
  const cal = new Map(calendars.map((c) => [c.name, c])).get(name)
  if (!cal) return { reason: 'missing' }
  if (protectedCalendar(cal.name, protectedNames)) return { reason: 'protected' }
  if (!cal.writable) return { reason: 'readonly' }
  return { calendar: cal }
}
