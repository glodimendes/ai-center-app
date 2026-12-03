// Time zones. Inside the app every timestamp is a wall-clock string in the computer's current zone
// (`2026-11-09T08:30:00`). What is stored is UTC (`…Z`), converted at the edges: when a file is read or
// written and when calendar events arrive. Dates without a time are never converted.
import { localISO } from './time'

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

/** Any stored or incoming timestamp as the current zone's wall clock. One without a zone already is. */
export const toWall = (s: string) => (isZoned(s) ? localISO(new Date(s)) : s)

/** A current-zone wall clock (or an already zoned timestamp) as stored: UTC. */
export const toUtc = (s: string) => `${new Date(s).toISOString().slice(0, 19)}Z`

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

/** Minutes `zone` is ahead of this computer's zone at an instant. */
export const aheadOf = (zone: string, at: Date) => offsetAt(zone, at.getTime()) + at.getTimezoneOffset()

/** The clock in `zone` at an instant, and how many dates it is away from the date here (-1, 0, 1). */
export function clockIn(zone: string, at: Date): { time: string; dayShift: number } {
  const there = new Date(at.getTime() + offsetAt(zone, at.getTime()) * 60_000)
  const here = Date.UTC(at.getFullYear(), at.getMonth(), at.getDate())
  const thatDay = Date.UTC(there.getUTCFullYear(), there.getUTCMonth(), there.getUTCDate())
  return { time: there.toISOString().slice(11, 16), dayShift: Math.round((thatDay - here) / 86_400_000) }
}

