import type { PlanVariant, Wish, WishThread } from '@shared/api'
import type { DayRule, Pin, Preferences, Task, WeekData, Weekday } from '@shared/types'
import { WEEKDAYS, addDays, atMinutes, isoDate, isoWeek, localISO, parseDate, startOfDay, toHM } from '@shared/time'

const VARIANTS: PlanVariant[] = ['balanced', 'deadlines', 'deep', 'light']
const HM = /^([01]\d|2[0-3]):[0-5]\d$/

export function wishDates(now: Date, days = 14) {
  return Array.from({ length: days }, (_, i) => addDays(startOfDay(now), i))
}

export function wishPrompt(text: string, prefs: Preferences, now: Date, headings: string[], thread?: WishThread): string {
  const dates = wishDates(now).map((d, i) => {
    const wh = prefs.workingHours[WEEKDAYS[d.getDay()] as Weekday]
    const name = i === 0 ? 'today, ' : i === 1 ? 'tomorrow, ' : ''
    return `${isoDate(d)} (${name}${d.toLocaleDateString('en-GB', { weekday: 'long' })}; working hours ${wh ? wh.join('–') : 'none'})`
  })
  const areas = prefs.categories.filter((c) => c.key !== 'other').map((c) => `${c.key} = ${c.label}`)
  const grid = Object.entries(prefs.allocation.hours).map(([k, row]) => `${k}: ${Object.entries(row).map(([d, h]) => `${d} ${h}h`).join(', ')}`)
  return [
    "Turn the user's wish for their planner into changes. Only change what the wish asks for; when it is vague, choose the smallest sensible change.",
    'Resolve relative days ("tomorrow", "Friday", "next Monday") with the dates below. "Morning" or "first half of the day" means from the start of working hours to about 12:30; "afternoon" from about 13:30 to the end of working hours.',
    'When the wish names a project or topic that matches a heading below, use "focus" for it (not "hours" for its area).',
    ...(thread?.said.length
      ? [
          `Earlier in this conversation the user said: ${thread.said.slice(-6).map((s) => `"""${s}"""`).join(' then ')}`,
          ...(thread.wish ? [`Your proposal so far (not saved yet): ${JSON.stringify(thread.wish)}. Answer with the complete proposal after applying the new message: keep what it doesn't change.`] : [])
        ]
      : []),
    `Wish: """${text}"""`,
    `Dates (next 14 days): ${dates.join('; ')}`,
    `Areas (use the key): ${areas.join('; ')}`,
    `Headings of the todo list (projects and topics; use the text exactly): ${headings.join('; ')}`,
    `Current hours set aside per area per weekday: ${grid.join(' | ') || 'none'}`,
    'Strategies: balanced (as set), deadlines (deadline-heavy), deep (more deep work), light (25% lighter week).',
    'Answer with JSON only:',
    '{"summary": "<one short sentence>", "strategy": "<optional: balanced|deadlines|deep|light>",',
    ' "focus": [{"date": "YYYY-MM-DD", "from": "HH:MM", "to": "HH:MM", "heading": "<a heading from the list>"}],',
    ' "limits": [{"date": "YYYY-MM-DD", "areas": ["<area key>"] (empty = all work), "maxMinutes": 0 (none) or a cap in minutes, "from": "HH:MM" (optional), "to": "HH:MM" (optional)}],',
    ' "hours": [{"date": "YYYY-MM-DD", "area": "<area key>", "hours": <number>}]}'
  ].join('\n')
}

const DAY_NAMES = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december']

const RANGE = /^\s*(?:(?:morning|afternoon|evening)\s+)?(?:-|–|to|until|till|through|thru)\s*(?:the\s+)?$/

/**
 * The days a request names ("tomorrow and Friday", "24 December", "24.12.", "Monday to Friday"), so only
 * those days are changed. Empty when it names none; null when it speaks of a longer span; 'unsupported' when
 * it gives a date outside the planned ones (or no date at all, like 31.02.).
 */
export function namedDays(text: string, now: Date): string[] | null | 'unsupported' {
  const t = text.toLowerCase()
  const dates = wishDates(now)
  const found: { at: number; end: number; i: number }[] = []
  const add = (m: RegExpMatchArray, i: number) => i >= 0 && found.push({ at: m.index!, end: m.index! + m[0].length, i })
  for (const m of t.matchAll(/\b(?:today|tonight)\b/g)) add(m, 0)
  for (const m of t.matchAll(/\b(day after )?tomorrow\b/g)) add(m, m[1] ? 2 : 1)
  DAY_NAMES.forEach((name, weekday) => {
    for (const m of t.matchAll(new RegExp(`\\b(next )?(?:${name}|${name.slice(0, 3)}(?=\\s+(?:morning|afternoon|evening)))\\b`, 'g'))) {
      // "next Friday" said on a Friday is in a week; a bare weekday is the coming one, today included.
      add(m, dates.findIndex((d, i) => d.getDay() === weekday && (i > 0 || !m[1])))
    }
  })
  let unsupported = false
  const explicit = (m: RegExpMatchArray, i: number) => (i < 0 ? (unsupported = true) : add(m, i))
  const onDate = (m: RegExpMatchArray, day: number, month: number, year = t.slice(m.index! + m[0].length).match(/^,?\s*(20\d\d)\b/)?.[1]) =>
    explicit(m, dates.findIndex((d) => d.getDate() === day && d.getMonth() === month && (!year || d.getFullYear() % 100 === Number(year) % 100)))
  // ISO dates, also unpadded ("2027-3-1").
  for (const m of t.matchAll(/\b(\d{4})-(\d{1,2})-(\d{1,2})\b/g)) explicit(m, dates.findIndex((d) => d.getFullYear() === Number(m[1]) && d.getMonth() === Number(m[2]) - 1 && d.getDate() === Number(m[3])))
  for (const m of t.matchAll(/(?<![\d.\/])(\d{1,2})[.\/](\d{1,2})([.\/]\d{2,4}|\.)?(?![\d\/]|\.\d|\s*h)/g)) {
    const [day, month, year] = [Number(m[1]), Number(m[2]) - 1, m[3]?.slice(1) || undefined]
    // A bare "2.5" or "1/3" is usually a number: it counts as a date only if it is one of the planned ones or reads like one.
    const reads = m[3] || /(?:^|\b(?:on|for|plan|only|until|till|from|to|and)\s+)$/.test(t.slice(0, m.index))
    if (reads || dates.some((d) => d.getDate() === day && d.getMonth() === month)) onDate(m, day, month, year)
  }
  MONTHS.forEach((name, month) => {
    const word = `(?:${name}|${name.slice(0, 3)})`
    const nth = '\\d{1,2}(?:st|nd|rd|th)?'
    const dash = '\\s*(?:-|–|to|until|through)\\s*'
    const patterns = [
      `\\b${nth}\\s+(?:of\\s+)?${word}\\b`,
      `\\b${word}\\s+${nth}\\b`,
      // The other end of "24–28 December" and "December 24–28".
      `\\b${nth}(?=${dash}${nth}\\s+(?:of\\s+)?${word}\\b)`,
      `(?<=\\b${word}\\s+${nth}${dash})${nth}\\b`
    ]
    for (const pattern of patterns) for (const m of t.matchAll(new RegExp(pattern, 'g'))) onDate(m, Number(m[0].match(/\d+/)![0]), month)
  })
  if (unsupported) return 'unsupported'
  // A span word widens the request ("plan my week, light Friday"), unless the days are restricted: "only Friday this week" is Friday.
  if (!(found.length && /\b(only|just)\b/.test(t)) && /\b(week|weeks|weekend|fortnight|month|\d+ days|next days|coming days|every ?day|daily)\b/.test(t)) return null
  found.sort((a, b) => a.at - b.at)
  const days = new Set(found.map((f) => f.i))
  // "move it from Monday to Friday" names two days, not the ones between.
  if (!/\b(move|shift|push|postpone|reschedule|swap)\b/.test(t)) {
    found.slice(1).forEach((b, k) => {
      const a = found[k]
      const gap = t.slice(a.end, b.at)
      if (!RANGE.test(gap) && !(/^\s*and\s*$/.test(gap) && /\bbetween\s+(?:the\s+)?$/.test(t.slice(0, a.at)))) return
      let to = b.i
      while (to < a.i) to += 7
      for (let i = a.i; i <= to && i < dates.length; i++) days.add(i)
    })
  }
  return [...days].sort((a, b) => a - b).map((i) => isoDate(dates[i]))
}

/** Keeps only what makes sense: known dates, areas, times and numbers. */
export function sanitizeWish(raw: unknown, prefs: Preferences, now: Date, headings: string[] = []): Wish {
  const r = (raw ?? {}) as Record<string, unknown>
  const dates = new Set(wishDates(now).map(isoDate))
  const areas = new Set(prefs.categories.map((c) => c.key))
  const list = (x: unknown) => (Array.isArray(x) ? x : []) as Record<string, unknown>[]
  return {
    summary: String(r.summary ?? '').slice(0, 200),
    ...(Array.isArray(r.days) && r.days.some((d) => dates.has(String(d))) ? { days: r.days.map(String).filter((d) => dates.has(d)) } : {}),
    strategy: VARIANTS.includes(r.strategy as PlanVariant) ? (r.strategy as PlanVariant) : undefined,
    limits: list(r.limits)
      .filter((l) => dates.has(String(l.date)))
      .map((l) => ({
        date: String(l.date),
        areas: (Array.isArray(l.areas) ? l.areas.map(String) : []).filter((a) => areas.has(a)),
        maxMinutes: Math.max(0, Math.min(24 * 60, Math.round(Number(l.maxMinutes) || 0))),
        ...(HM.test(String(l.from ?? '')) ? { from: String(l.from) } : {}),
        ...(HM.test(String(l.to ?? '')) ? { to: String(l.to) } : {})
      })),
    hours: list(r.hours)
      .filter((h) => dates.has(String(h.date)) && areas.has(String(h.area)) && Number.isFinite(Number(h.hours)))
      .map((h) => ({ date: String(h.date), area: String(h.area), hours: Math.max(0, Math.min(14, Math.round(Number(h.hours) * 2) / 2)) })),
    focus: list(r.focus)
      .map((f) => ({ date: String(f.date), from: String(f.from ?? ''), to: String(f.to ?? ''), heading: matchHeading(String(f.heading ?? ''), headings) }))
      .filter((f): f is Wish['focus'][number] => dates.has(f.date) && HM.test(f.from) && HM.test(f.to) && f.from < f.to && Boolean(f.heading))
  }
}

/**
 * A request that names days changes those days only: other dates are dropped. In auto planning a strategy is
 * too, since it would re-arrange every day; in manual planning it only shapes the proposed blocks.
 */
export function keepToDays(wish: Wish, manual: boolean): Wish {
  if (!wish.days) return wish
  const on = <T extends { date: string }>(list: T[]) => list.filter((x) => wish.days!.includes(x.date))
  return { ...wish, limits: on(wish.limits), hours: on(wish.hours), focus: on(wish.focus), strategy: manual ? wish.strategy : undefined }
}

/** A heading as written in the todo list ("ETH › Thesis"), matched on the whole path or its last part, any case. */
function matchHeading(name: string, headings: string[]): string | null {
  const n = name.trim().toLowerCase()
  if (!n) return null
  return headings.find((h) => h.toLowerCase() === n) ?? headings.find((h) => h.split(' › ').pop()!.toLowerCase() === n) ?? headings.find((h) => h.toLowerCase().includes(n)) ?? null
}

/**
 * Focus time becomes pinned blocks in the free part of the span (around calendar events and existing
 * pins), holding only the heading's open tasks, most urgent first. `busy` and `now` are in epoch ms. Time before
 * `now` is never pinned, so a focus slot that starts while the preview is open changes the plan and Accept asks again.
 */
export function focusPins(wish: Wish, tasks: Task[], busy: { s: number; e: number }[], stamp: string, now = -Infinity): Pin[] {
  const out: Pin[] = []
  const openIds = new Set(tasks.filter((t) => !t.done).map((t) => t.id))
  const rank = { urgent: 0, high: 1, medium: 2, low: 3 } as const
  wish.focus.forEach((f, i) => {
    const under = tasks
      .filter((t) => !t.done && !t.childIds.some((id) => openIds.has(id)) && (t.section.join(' › ') === f.heading || t.section.join(' › ').startsWith(f.heading + ' › ')))
      .sort((a, b) => (a.due ?? '9999').localeCompare(b.due ?? '9999') || rank[a.priority] - rank[b.priority])
    if (!under.length) return
    const day = parseDate(f.date)
    const from = Math.max(atMinutes(day, toHM(f.from)).getTime(), Math.ceil(now / 300_000) * 300_000)
    let free = [{ s: from, e: atMinutes(day, toHM(f.to)).getTime() }].filter((x) => x.e > x.s)
    for (const b of busy) free = free.flatMap((x) => (b.e <= x.s || b.s >= x.e ? [x] : [{ s: x.s, e: b.s }, { s: b.e, e: x.e }].filter((y) => y.e - y.s > 0)))
    free
      .filter((x) => x.e - x.s >= 30 * 60_000)
      .forEach((x, k) =>
        out.push({ blockId: `wish:${f.date}:${stamp}:${i}:${k}`, category: under[0].category, title: f.heading.split(' › ').pop()!, start: localISO(new Date(x.s)), end: localISO(new Date(x.e)), taskIds: under.map((t) => t.id) })
      )
  })
  return out
}

/** The weeks with the wish written into their overrides (pure: used for the preview and to save). */
export function weeksWithWish(weeks: Record<string, WeekData>, wish: Wish, prefs: Preferences, stamp: string, pins: Pin[] = []): Record<string, WeekData> {
  const out = { ...weeks }
  const week = (date: string) => {
    const key = isoWeek(parseDate(date))
    const w = out[key] ?? { week: key, log: [], pins: [] }
    out[key] = { ...w, overrides: { ...w.overrides } }
    return out[key].overrides!
  }
  wish.limits.forEach((l, i) => {
    const o = week(l.date)
    const rule: DayRule = { id: `wish-${stamp}-${i}`, label: `Wish: ${wish.summary || 'limit'}`.slice(0, 60), enabled: true, when: 'dates', dates: [l.date], weekdays: [], areas: l.areas, maxMinutes: l.maxMinutes, from: l.from, to: l.to }
    o.dayRules = [...(o.dayRules ?? []), rule]
  })
  for (const p of pins) {
    const key = isoWeek(new Date(p.start))
    const w = out[key] ?? { week: key, log: [], pins: [] }
    out[key] = { ...w, pins: [...w.pins, p] }
  }
  for (const h of wish.hours) {
    const o = week(h.date)
    const grid = JSON.parse(JSON.stringify(o.grid ?? prefs.allocation.hours)) as Record<string, Partial<Record<Weekday, number>>>
    grid[h.area] = { ...grid[h.area], [WEEKDAYS[parseDate(h.date).getDay()] as Weekday]: h.hours }
    o.grid = grid
  }
  return out
}

/** One line per change, for the preview. */
export function describeWish(wish: Wish, prefs: Preferences): string[] {
  const label = (k: string) => prefs.categories.find((c) => c.key === k)?.label ?? k
  const day = (d: string) => parseDate(d).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })
  const lines = [
    ...wish.limits.map((l) => {
      const what = l.areas.length ? l.areas.map(label).join(', ') : 'work'
      if (l.maxMinutes > 0) return `${day(l.date)}: at most ${Math.round(l.maxMinutes / 6) / 10}h of ${what}`
      const span = l.from && l.to ? `between ${l.from} and ${l.to}` : l.from ? `after ${l.from}` : l.to ? `before ${l.to}` : 'all day'
      return `${day(l.date)}: no ${what} ${span}`
    }),
    ...wish.hours.map((h) => `${day(h.date)}: ${h.hours}h for ${label(h.area)}`)
  ]
  for (const f of wish.focus) lines.push(`${day(f.date)} ${f.from}–${f.to}: focus on ${f.heading} (its tasks only, around your calendar events)`)
  if (wish.strategy) lines.push(`Strategy: ${wish.strategy}`)
  return lines
}
