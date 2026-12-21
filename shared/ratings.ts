// Baseline measures, first slice: was a triage card or the brief useful, what was missed, and the minutes spent on inbox and admin.
// Stored as a `ratings:` list in the app-owned weekly file. No pass or fail numbers: the Review card only shows what happened.
import type { WeekData } from './types'

export type RatingKind = 'triage' | 'brief' | 'missed'

export interface Rating {
  /** YYYY-MM-DD, the local day it was given. */
  date: string
  kind: RatingKind
  useful?: boolean
  /** "Something was missed" taps. */
  missed?: boolean
  /** The card the rating is about (a result's path or a mail id): rating it again replaces the earlier tap. */
  ref?: string
  note?: string
}

/** Timer titles (any case) whose recorded time counts as inbox or admin time. */
export const BASELINE_LABELS = ['inbox', 'admin']

export interface BaselineWeek {
  /** Minutes of recorded time titled inbox or admin. */
  minutes: number
  rated: number
  useful: number
  misses: number
}

export function summarizeBaseline(week: WeekData | undefined): BaselineWeek {
  const out: BaselineWeek = { minutes: 0, rated: 0, useful: 0, misses: 0 }
  for (const e of week?.log ?? []) if (BASELINE_LABELS.includes(e.title.trim().toLowerCase())) out.minutes += e.actualMin
  for (const r of week?.ratings ?? []) {
    if (r.missed) out.misses++
    else if (typeof r.useful === 'boolean') {
      out.rated++
      if (r.useful) out.useful++
    }
  }
  return out
}

/** Adds a rating; one with the same kind and ref replaces the earlier one. Notes are cut to one line. */
export function withRating(list: Rating[] | undefined, r: Rating): Rating[] {
  const clean: Rating = { date: r.date, kind: r.kind, ...(typeof r.useful === 'boolean' ? { useful: r.useful } : {}), ...(r.missed ? { missed: true } : {}), ...(r.ref ? { ref: r.ref.slice(0, 300) } : {}), ...(r.note?.trim() ? { note: r.note.replace(/\s+/g, ' ').trim().slice(0, 200) } : {}) }
  const rest = (list ?? []).filter((x) => !(clean.ref && x.kind === clean.kind && x.ref === clean.ref))
  return [...rest, clean]
}
