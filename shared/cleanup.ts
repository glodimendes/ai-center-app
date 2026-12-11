// Housekeeping: how long the app keeps what it wrote itself, and the shapes the cleanup preview uses.
import { parseDate } from './time'

export interface Retention {
  /** Days a daily brief is kept. */
  briefs: number
  /** Days a result posted by an outside tool is kept (once you have dealt with it). */
  results: number
  /** Days the app's own usage log is kept. */
  data: number
}
export const DEFAULT_RETENTION: Retention = { briefs: 30, results: 30, data: 90 }
/** A shorter setting is raised to this, so a typo can't empty a folder. */
export const MIN_RETENTION_DAYS = 7

export const retentionOf = (r?: Partial<Retention>): Retention => {
  const days = (v: unknown, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(MIN_RETENTION_DAYS, Math.round(v)) : fallback)
  return { briefs: days(r?.briefs, DEFAULT_RETENTION.briefs), results: days(r?.results, DEFAULT_RETENTION.results), data: days(r?.data, DEFAULT_RETENTION.data) }
}

/** `day` if it is a real calendar date written YYYY-MM-DD (2026-02-31 is not: Date would roll it into March), else null. */
export function validDay(day: string | undefined): string | null {
  if (!day || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return null
  const d = parseDate(day)
  const back = `${String(d.getFullYear()).padStart(4, '0')}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  return back === day ? day : null
}

/** A file from `day` (YYYY-MM-DD) is stale once it is more than `keepDays` old on `today`. An invalid date is never stale. */
export const isStale = (day: string, today: string, keepDays: number) => validDay(day) !== null && validDay(today) !== null && Math.round((parseDate(today).getTime() - parseDate(day).getTime()) / 86_400_000) > keepDays

export type CleanupArea = 'briefs' | 'results' | 'data'
export interface CleanupFile {
  /** The vault, or the app's own data folder. */
  where: 'vault' | 'data'
  /** Relative to that root. */
  path: string
  area: CleanupArea
  day: string
  bytes: number
}
export const cleanupKey = (f: Pick<CleanupFile, 'where' | 'path'>) => `${f.where}:${f.path}`

export interface CleanupPreview {
  files: CleanupFile[]
  /** Files the last cleanup removed that Undo can still bring back. */
  undoable: number
}
