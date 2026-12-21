import { dump, load } from 'js-yaml'
import type { CategoryPref, LogEntry, Pin, WeekData, WeekOverrides } from '@shared/types'
import { fmtDuration } from '@shared/time'
import { currentZone, isZoned, toUtc, toWall } from '@shared/zones'

const DATA_RE = /```yaml planner\r?\n([\s\S]*?)```/

const rawData = (text: string) => {
  const m = text.match(DATA_RE)
  return (m ? load(m[1]) : null) as Partial<WeekData> | null
}

/** Applies `fn` to every timestamp in a week. A log entry's date follows its start when that changes day. */
function mapTimes(data: WeekData, fn: (s: string) => string): WeekData {
  const span = <T extends { start: string; end: string }>(x: T): T => ({ ...x, start: fn(x.start), end: fn(x.end) })
  const out: WeekData = {
    ...data,
    log: data.log.map((e) => {
      const start = fn(e.start)
      return { ...e, start, date: start === e.start ? e.date : toWall(start).slice(0, 10) }
    }),
    pins: data.pins.map(span)
  }
  if (data.overrides?.holds) out.overrides = { ...data.overrides, holds: data.overrides.holds.map(span) }
  return out
}

/** True while a week holds times written without a zone. */
export function hasNaiveTimes(text: string): boolean {
  const d = rawData(text)
  return [...(d?.log ?? []).map((e) => e.start), ...(d?.pins ?? []).map((p) => p.start), ...(d?.overrides?.holds ?? []).map((h) => h.start)].some((s) => !isZoned(String(s)))
}

/** Stored times arrive as the current zone's wall clock; `read` replaces that when converting old entries. */
export function parseWeekly(text: string, week: string, read: (s: string) => string = toWall): WeekData {
  const data = rawData(text)
  const out: WeekData = { week, log: data?.log ?? [], pins: data?.pins ?? [] }
  if (data?.notes) out.notes = data.notes
  if (Array.isArray(data?.ratings) && data.ratings.length) out.ratings = data.ratings.filter((r) => r && typeof r.date === 'string' && r.kind)
  const o = cleanOverrides(data?.overrides)
  if (o) out.overrides = o
  return mapTimes(out, read)
}

/** Drops empty lists so the yaml key is omitted when there's nothing to keep. */
export function cleanOverrides(o: WeekOverrides | undefined): WeekOverrides | undefined {
  if (!o) return undefined
  const out: WeekOverrides = {}
  if (o.dismissed?.length) out.dismissed = [...new Set(o.dismissed)]
  const assignments = (o.assignments ?? []).filter((a) => a.taskIds?.length)
  if (assignments.length) out.assignments = assignments
  if (o.exclusions?.length) out.exclusions = o.exclusions
  if (o.holds?.length) out.holds = o.holds
  if (o.dayPicks && Object.keys(o.dayPicks).length) out.dayPicks = o.dayPicks
  if (o.grid && Object.keys(o.grid).length) out.grid = o.grid
  if (o.dayRules?.length) out.dayRules = o.dayRules
  return Object.keys(out).length ? out : undefined
}

function yamlData(data: WeekData) {
  const overrides = cleanOverrides(data.overrides)
  return { ...(data.notes ? { notes: data.notes } : {}), log: data.log, pins: data.pins satisfies Pin[], ...(data.ratings?.length ? { ratings: data.ratings } : {}), ...(overrides ? { overrides } : {}) }
}

const cell = (s: string) => s.replace(/\|/g, '\\|').replace(/\n/g, ' ')

/** The app owns this file: a readable summary plus a YAML block it parses back. */
export function serializeWeekly(data: WeekData, categories: CategoryPref[], utc = false): string {
  const label = (key: string) => categories.find((c) => c.key === key)?.label ?? key
  const log = [...data.log].sort((a, b) => a.start.localeCompare(b.start))
  const totals = new Map<string, { planned: number; actual: number }>()
  for (const e of log) {
    const t = totals.get(e.category) ?? { planned: 0, actual: 0 }
    t.planned += e.plannedMin
    t.actual += e.actualMin
    totals.set(e.category, t)
  }

  const rows = log.map(
    (e: LogEntry) =>
      `| ${e.start.slice(0, 10)} ${e.start.slice(11, 16)} | ${cell(e.title)} | ${label(e.category)} | ${fmtDuration(e.plannedMin)} | ${fmtDuration(e.actualMin)} | ${e.status} | ${cell(e.note ?? '')} |`
  )
  const totalRows = [...totals].map(([k, t]) => `| ${label(k)} | ${fmtDuration(t.planned)} | ${fmtDuration(t.actual)} |`)

  return [
    `# Week ${data.week}`,
    '',
    'Written by the AI Center app: planned vs actual time per logged block. The YAML block at the end is what the app reads; edit it carefully.',
    ...(utc ? ['', `Times in the tables are ${currentZone()} time; the YAML block stores UTC.`] : []),
    '',
    ...(data.notes ? ['## Focus', '', data.notes.trim(), ''] : []),
    '## Totals',
    '',
    '| Category | Planned | Actual |',
    '| --- | --- | --- |',
    ...(totalRows.length ? totalRows : ['| — | — | — |']),
    '',
    '## Log',
    '',
    '| When | Block | Category | Planned | Actual | Status | Note |',
    '| --- | --- | --- | --- | --- | --- | --- |',
    ...(rows.length ? rows : ['| — | — | — | — | — | — | — |']),
    '',
    '## Data',
    '',
    '```yaml planner',
    dump(yamlData(utc ? mapTimes(data, toUtc) : data), { lineWidth: 160 }).trimEnd(),
    '```',
    ''
  ].join('\n')
}
