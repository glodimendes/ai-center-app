// Time zones. Inside the app every timestamp is a wall-clock string (`2026-11-09T08:30:00`) in the zone of
// its date: the computer's current zone, except future dates covered by a planned trip. What is stored is UTC (`…Z`), converted at the edges: when a file is read or
// written and when calendar events arrive. Dates without a time are never converted.
import { isoDate, localISO } from './time'

const ZONED_RE = /(Z|[+-]\d{2}:?\d{2})$/

export const currentZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone

export const isZoned = (s: string) => ZONED_RE.test(s)

/** Minutes the zone is ahead of UTC at that instant. */
function offsetAt(zone: string, at: number): number {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(at)
  const n = (type: string) => Number(parts.find((p) => p.type === type)!.value)
  return Math.round((Date.UTC(n('year'), n('month') - 1, n('day'), n('hour'), n('minute'), n('second')) - at) / 60_000)
}

/**
 * The instant a wall-clock time in `zone` stands for, by the zone database's rules for that date.
 * A time that happens twice (clocks go back) means the first; one that never happens (clocks jump
 * forward) means the same distance after the jump, as `new Date` does for the computer's own zone.
 */
export function instantIn(wall: string, zone: string): Date {
  const asUtc = Date.parse(`${wall.slice(0, 19)}Z`)
  // The offsets in force a day either side cover any change near this time.
  const before = offsetAt(zone, asUtc - 86_400_000)
  const after = offsetAt(zone, asUtc + 86_400_000)
  const valid = [before, after].map((o) => [o, asUtc - o * 60_000]).filter(([o, at]) => offsetAt(zone, at) === o)
  return new Date(valid.length ? Math.min(...valid.map(([, at]) => at)) : asUtc - before * 60_000)
}

/** From this date on the user is in `zone`; going back is another trip. */
export interface Trip {
  from: string
  zone: string
}

let trips: Trip[] = []

/** Settings: the planned trips, set in both processes whenever they change. */
export function setTrips(list: Trip[] = []) {
  trips = [...list].sort((a, b) => a.from.localeCompare(b.from))
}

/** What wall-clock strings mean: the computer's zone, the date it is, and the trips planned. */
export interface Clock {
  zone: string
  today: string
  trips: Trip[]
}

export const clockNow = (): Clock => ({ zone: currentZone(), today: isoDate(new Date()), trips })

const ahead = (c: Clock) => c.trips.filter((t) => t.from > c.today)

/** True while the same strings stand for the same moments under both. */
export const sameClock = (a: Clock, b: Clock) => a.zone === b.zone && JSON.stringify(ahead(a)) === JSON.stringify(ahead(b))

/** The zone a date's times are in. Today and the past follow the computer: a trip only says what's coming. */
export const zoneOn = (date: string, clock = clockNow()) => ahead(clock).filter((t) => t.from <= date).pop()?.zone ?? clock.zone

/** An instant as the clock in `zone`. */
export const wallIn = (at: Date, zone: string) => (sameZone(zone, currentZone()) ? localISO(at) : new Date(at.getTime() + offsetAt(zone, at.getTime()) * 60_000).toISOString().slice(0, 16) + ':00')

const offsetText = (min: number) => `${min < 0 ? '-' : '+'}${String(Math.floor(Math.abs(min) / 60)).padStart(2, '0')}:${String(Math.abs(min) % 60).padStart(2, '0')}`

/** An instant as the wall clock of the date it falls on. */
function wallAt(at: Date): string {
  const clock = clockNow()
  if (!ahead(clock).length) return localISO(at)
  const zones = [clock.zone, ...ahead(clock).map((t) => t.zone)]
  const walls = zones.map((zone) => ({ zone, wall: wallIn(at, zone) }))
  const fits = walls.filter((w) => sameZone(zoneOn(w.wall.slice(0, 10), clock), w.zone))
  // Flying east a few hours belong to two dates: the arrival one (the later clock) wins.
  if (fits.length) return fits.map((w) => w.wall).sort().pop()!
  // Flying west a few hours belong to none: the departure clock, with its offset so the moment survives.
  const left = walls.sort((a, b) => a.wall.localeCompare(b.wall)).pop()!
  return `${left.wall.slice(0, 19)}${offsetText(offsetAt(left.zone, at.getTime()))}`
}

/** Any stored or incoming timestamp as the app's wall clock. One without a zone already is. */
export const toWall = (s: string) => (isZoned(s) ? wallAt(new Date(s)) : s)

const instantOf = (s: string, clock: Clock) => (isZoned(s) ? new Date(s) : instantIn(s, zoneOn(s.slice(0, 10), clock)))

/** An app wall clock (or an already zoned timestamp) as stored: UTC. */
export const toUtc = (s: string) => `${instantOf(s, clockNow()).toISOString().slice(0, 19)}Z`

/** A wall clock written under another clock (zone changed, trips edited, a trip's date arrived). */
export const rewall = (s: string, from: Clock) => (sameClock(from, clockNow()) ? s : wallAt(instantOf(s, from)))

/** How times written without a zone are to be read: `zone` up to and including `until`, `after` later. */
export interface ZoneHistory {
  zone: string
  until: string
  after: string
}

export const legacyToUtc = (wall: string, h: ZoneHistory) => (isZoned(wall) ? toUtc(wall) : toUtc(instantIn(wall, wall.slice(0, 10) <= h.until ? h.zone : h.after).toISOString()))

/** A zone the user named, for the hour columns on Today and Week (Settings → General → Time zone). */
export interface NamedZone {
  zone: string
  label: string
}

export const MAX_ZONES = 3

/** One name per zone: the system resolves renamed ones alike (Asia/Kolkata, Asia/Calcutta). */
const canonical = (zone: string) => new Intl.DateTimeFormat('en-US', { timeZone: zone }).resolvedOptions().timeZone

export const sameZone = (a: string, b: string) => canonical(a) === canonical(b)

/**
 * Labels belong to zones, not columns: the saved zone the computer is in becomes the main column and every
 * other saved one stays beside it, in order. Away from all of them, they are all beside the city here.
 */
export function zoneColumns(zones: NamedZone[], here: string): { own: NamedZone; extra: NamedZone[] } {
  const named = (z: NamedZone) => ({ zone: z.zone, label: z.label || cityOf(z.zone) })
  const own = zones.find((z) => sameZone(z.zone, here))
  return { own: named(own ?? { zone: here, label: '' }), extra: zones.filter((z) => z !== own).slice(0, MAX_ZONES).map(named) }
}

export const cityOf = (zone: string) => zone.slice(zone.lastIndexOf('/') + 1).replace(/_/g, ' ')

/** Minutes `zone` is ahead of `home` at an instant. */
export const aheadOf = (zone: string, at: Date, home = currentZone()) => offsetAt(zone, at.getTime()) - offsetAt(home, at.getTime())

/** The clock in `zone` at an instant, and how many dates it is away from the date in `home` (-1, 0, 1). */
export function clockIn(zone: string, at: Date, home = currentZone()): { time: string; dayShift: number } {
  const there = new Date(at.getTime() + offsetAt(zone, at.getTime()) * 60_000)
  const base = new Date(at.getTime() + offsetAt(home, at.getTime()) * 60_000)
  const here = Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), base.getUTCDate())
  const thatDay = Date.UTC(there.getUTCFullYear(), there.getUTCMonth(), there.getUTCDate())
  return { time: there.toISOString().slice(11, 16), dayShift: Math.round((thatDay - here) / 86_400_000) }
}

