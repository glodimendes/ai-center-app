// A deadline is a date that ends at midnight in some zone: the one on its line (`tz:`), else the default
// from Settings, else wherever the computer is. `dueEnd` holds the moment, only when it differs from
// midnight here, so tasks without zones behave as plain dates.
import { addDays, isoDate, localISO, parseDate } from './time'
import { instantIn, wallIn, zoneOn } from './zones'

export interface Deadline {
  due?: string
  dueEnd?: string
}

export function isZone(zone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: zone })
    return true
  } catch {
    return false
  }
}

/** When `due` ends in `zone`, on the clock of that date; undefined when that is simply its midnight. */
export function deadlineEnd(due: string, zone: string): string | undefined {
  const next = addDays(parseDate(due), 1)
  const end = instantIn(`${isoDate(next)}T00:00:00`, zone)
  const midnight = localISO(next)
  const wall = wallIn(end, zoneOn(due))
  return wall === midnight ? undefined : wall
}

export const dueEndMs = (t: Deadline) => (t.dueEnd ? new Date(t.dueEnd) : addDays(parseDate(t.due!), 1)).getTime()

/** The last date here on which the task can still be done in time. */
export const dueDay = (t: Deadline) => isoDate(new Date(dueEndMs(t) - 1))

export const isOverdue = (t: Deadline, now = Date.now()) => Boolean(t.due) && now >= dueEndMs(t)

/** "2027-01-31", plus when that is here if the zone moves it. */
export const dueText = (t: Deadline) => (t.dueEnd ? `${t.due}, ends ${dueDay(t) === t.due ? '' : `${dueDay(t)} `}${endClock(t)} here` : t.due!)

/** The clock time here at which a zoned deadline ends ("24:00" for the midnight closing its day). */
export const endClock = (t: Deadline) => (!t.dueEnd ? '' : t.dueEnd.slice(11, 16) === '00:00' ? '24:00' : t.dueEnd.slice(11, 16))
