// When a scheduled agent run is due. Pure: the controller ticks, this decides. A run missed while the app was closed is skipped, never caught up.

export interface AgentSchedule {
  /** Local times of day, "HH:MM". */
  times: string[]
  paused: boolean
}

export const NO_SCHEDULE: AgentSchedule = { times: [], paused: false }
/** A slot this recent (and not yet seen by a tick) still runs; an older one counts as missed. */
export const GRACE_MS = 5 * 60_000

export function parseTimes(text: string): string[] {
  const out = new Set<string>()
  for (const part of text.split(/[\s,;]+/)) {
    const m = part.match(/^(\d{1,2}):(\d{2})$/)
    if (m && +m[1] < 24 && +m[2] < 60) out.add(`${m[1].padStart(2, '0')}:${m[2]}`)
  }
  return [...out].sort()
}

/** Every slot (a Date) of the schedule in (from, to], looking at the days the span touches. */
function slotsBetween(times: string[], from: number, to: number): Date[] {
  const out: Date[] = []
  const day = new Date(from)
  day.setHours(0, 0, 0, 0)
  for (; day.getTime() <= to; day.setDate(day.getDate() + 1)) {
    for (const t of times) {
      const d = new Date(day)
      d.setHours(+t.slice(0, 2), +t.slice(3, 5), 0, 0)
      if (d.getTime() > from && d.getTime() <= to) out.push(d)
    }
  }
  return out.sort((a, b) => a.getTime() - b.getTime())
}

export interface Tick {
  /** Run now (the newest slot inside the grace window), unless paused. */
  due: Date | null
  /** Slots that passed unseen and are too old to run: only the newest is worth a line. */
  missed: Date | null
  /** A due slot that was not run because the schedule is paused. */
  pausedSkip: Date | null
}

/** `startedAt`: when this process began. A slot at or before it passed while the app was closed: missed, never due. */
export function tick(s: AgentSchedule, lastTick: number, now: number, startedAt = 0): Tick {
  const slots = slotsBetween(s.times, lastTick, now)
  const live = (d: Date) => now - d.getTime() <= GRACE_MS && d.getTime() > startedAt
  const fresh = slots.filter(live)
  const old = slots.filter((d) => !live(d))
  const newest = fresh.at(-1) ?? null
  return { due: s.paused ? null : newest, pausedSkip: s.paused ? newest : null, missed: old.at(-1) ?? null }
}

export const hhmm = (d: Date) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`

// --- single flight: a lock file per role that survives a crash ---
export interface Lock {
  pid: number
  startedAt: number
  /** Who created it: only the owner removes it. */
  owner?: string
}

/** Held means a live process started it and it is younger than `staleMs`. */
export function lockHeld(lock: Lock | null, now: number, staleMs: number, alive: (pid: number) => boolean): boolean {
  if (!lock) return false
  if (now - lock.startedAt > staleMs) return false
  return alive(lock.pid)
}

export const ASSISTANT_SLOTS = [
  { id: 'morning', label: 'Morning brief and mail triage', time: '07:00' },
  { id: 'afternoon', label: 'Afternoon mail triage', time: '14:00' },
  { id: 'evening', label: 'Evening wrap-up and mail triage', time: '19:00' }
] as const

export type AssistantSlot = typeof ASSISTANT_SLOTS[number]['id']
export interface AssistantSchedule {
  paused: boolean
  slots: Record<AssistantSlot, { time: string; enabled: boolean }>
}
export interface SlotRun {
  at: number
  runId?: string
  note?: string
}

export function assistantSettings(saved?: AssistantSchedule): AssistantSchedule {
  const slots = {} as AssistantSchedule['slots']
  for (const { id, time } of ASSISTANT_SLOTS) {
    const slot = saved?.slots?.[id]
    slots[id] = { time: typeof slot?.time === 'string' ? parseTimes(slot.time)[0] ?? time : time, enabled: slot?.enabled !== false }
  }
  return { paused: saved?.paused === true, slots }
}

export function assistantTick(schedule: AssistantSchedule, last: number, now: number, startedAt: number) {
  return ASSISTANT_SLOTS.flatMap(({ id }) => {
    const slot = schedule.slots[id]
    if (!slot.enabled) return []
    const { due, missed, pausedSkip } = tick({ times: [slot.time], paused: schedule.paused }, last, now, startedAt)
    const at = due ?? pausedSkip ?? missed
    if (!at) return []
    return [{ id, at: at.getTime(), due: !!due, note: pausedSkip ? 'Skipped: paused.' : due ? undefined : 'Missed while the app was closed or inactive.' }]
  }).sort((a, b) => b.at - a.at)
}
