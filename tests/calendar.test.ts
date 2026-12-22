import { describe, expect, it } from 'vitest'
import type { AppState } from '@shared/api'
import { areaColor } from '../src/lib/areaColor'
import { calendarColor } from '../src/lib/util'
import type { Block, CalendarInfo, Preferences, Task } from '@shared/types'
import { blockOps, newEventProblem, rrule } from '../electron/main/calendar/sync'
import { plan } from '../electron/main/scheduler/plan'
import { wishPrompt } from '../electron/main/scheduler/wish'
import { monthCells, newBlocks, planChanges, rangeDays, shiftDate } from '../src/lib/calendar'
import { dropPatch, groupTasks } from '../src/lib/taskGroups'
import { patchTask, takeDone } from '../electron/main/vault/edits'
import { parseTasks } from '../electron/main/vault/parser'
import { TEST_PREFERENCES } from './sample/preferences'

// Monday 2026-11-09, 07:00 local.
const now = new Date(2026, 10, 9, 7, 0)
const prefs: Preferences = { ...TEST_PREFERENCES, protectedCalendars: ['Birthdays'] }
const calendars: CalendarInfo[] = [
  { id: 'study', name: 'Study Schedule', color: '#00f', writable: true },
  { id: 'bday', name: 'Birthdays', color: '#888', writable: true },
  { id: 'ro', name: 'Holidays', color: '#888', writable: false }
]

let n = 0
const task = (title: string, extra: Partial<Task> = {}): Task => ({ id: `c${++n}`, file: 'x.md', line: n, indent: 0, title, done: false, section: [], category: 'thesis', priority: 'medium', childIds: [], ...extra })

describe('display colours', () => {
  it('uses the calendar setting, then the provider ID, then the provider name', () => {
    const state = { settings: { calendarColors: { 'Study Schedule': '#123' } }, calendar: { calendars } } as unknown as AppState
    expect(calendarColor(state, 'Study Schedule', 'ro')).toBe('#123')
    expect(calendarColor(state, 'Renamed calendar', 'study')).toBe('#00f')
    delete state.settings.calendarColors?.['Study Schedule']
    expect(calendarColor(state, 'Study Schedule', 'missing')).toBe('#00f')
    expect(calendarColor(state, 'Unknown')).toBeUndefined()
  })

  it('uses the configured area hue and a neutral fallback', () => {
    const state = { vault: { preferences: { categories: [{ key: 'work', hue: 'coral' }] } } } as unknown as AppState
    expect(areaColor(state, 'work')).toBe('var(--area-coral)')
    expect(areaColor(state, 'unknown')).toBe('var(--area-slate)')
  })
})

describe('calendar ranges', () => {
  it('shows six Monday-first weeks for a month, across the clock change', () => {
    const cells = monthCells('2026-10-15')
    expect(cells).toHaveLength(42)
    expect(cells[0]).toBe('2026-09-28')
    expect(new Set(cells).size).toBe(42)
  })

  it('steps by what is on screen, keeping the day number in shorter months', () => {
    expect(rangeDays('week', '2026-11-12')[0]).toBe('2026-11-09')
    expect(shiftDate('3day', '2026-11-09', 1)).toBe('2026-11-12')
    expect(shiftDate('month', '2027-01-31', 1)).toBe('2027-02-28')
    expect(shiftDate('week', '2027-03-26', 1)).toBe('2027-04-02')
  })
})

describe('manual planning', () => {
  const due = task('Report', { estimateMin: 60, due: '2026-11-12' })
  const huge = task('Too big', { estimateMin: 6000, due: '2026-11-10' })
  const week = { week: '2026-W46', log: [], pins: [{ blockId: 'pin:a', category: 'thesis', title: 'Mine', start: '2026-11-09T09:00:00', end: '2026-11-09T10:00:00', taskIds: [], fill: true }] }
  const p = plan({ tasks: [due, huge], events: [], prefs, weeks: { '2026-W46': week }, now, placeTasks: false })

  it('keeps the blocks made by hand and places nothing else', () => {
    expect(p.blocks.filter((b) => b.kind !== 'break').map((b) => [b.id, b.chunks.length])).toEqual([['pin:a', 0]])
    expect(p.warnings.some((w) => w.kind === 'unscheduled')).toBe(false)
  })

  it('warns about a deadline only when the free time before it cannot hold the work', () => {
    expect(p.warnings.filter((w) => w.level === 'risk').map((w) => w.taskId)).toEqual([huge.id])
  })

  it('proposes only new blocks inside the chosen days', () => {
    const full = plan({ tasks: [due], events: [], prefs, weeks: { '2026-W46': week }, now })
    const added = newBlocks(full.blocks, p.blocks, 'day', '2026-11-09', now)
    expect(added.every((b) => b.start.startsWith('2026-11-09') && b.id !== 'pin:a')).toBe(true)
  })
})

describe('planChanges', () => {
  const b = (id: string, start: string, ...tasks: string[]): Block => ({ id, kind: 'proposed', category: 'thesis', title: 'Work', start: `${start}:00`, end: `${start.slice(0, 11)}${Number(start.slice(11, 13)) + 1}:00:00`, calendarName: '', chunks: tasks.map((taskId) => ({ taskId, minutes: 60 })) })

  it('lists additions, moves and removals by what a block holds, not by its id', () => {
    const current = [b('1', '2026-11-09T09:00', 'a'), b('2', '2026-11-09T11:00', 'b'), b('3', '2026-11-10T09:00', 'c'), b('4', '2026-11-08T09:00', 'past')]
    const proposed = [b('9', '2026-11-09T09:00', 'a'), b('1', '2026-11-10T14:00', 'b'), b('2', '2026-11-11T09:00', 'd')]
    const out = planChanges(proposed, current, null, now)
    expect(out.add.map((x) => x.id)).toEqual(['2'])
    expect(out.move.map((m) => [m.from.id, m.to.id])).toEqual([['2', '1']])
    expect(out.remove.map((x) => x.id)).toEqual(['3'])
    expect(planChanges(proposed, current, ['2026-11-09'], now).remove.map((x) => x.id)).toEqual(['2'])
  })

  it('counts a new length, calendar or task time as a change', () => {
    const was = b('1', '2026-11-09T09:00', 'a')
    for (const to of [{ ...was, end: '2026-11-09T11:00:00' }, { ...was, calendarName: 'Work' }, { ...was, chunks: [{ taskId: 'a', minutes: 30 }] }]) {
      expect(planChanges([to], [was], null, now)).toEqual({ add: [], move: [{ from: was, to }], remove: [] })
    }
  })
})

describe('writing one block at once', () => {
  const block: Block = { id: 'pin:a', kind: 'pinned', category: 'thesis', title: 'Mine', start: '2026-11-09T09:00:00', end: '2026-11-09T10:00:00', calendarName: 'Study Schedule', chunks: [] }
  const ops = (b: Block | undefined, existing?: { eventId: string; calendarId: string }) => blockOps('pin:a', b, existing, calendars, prefs, [])

  it('creates, updates and deletes only that block', () => {
    expect(ops(block).ops.map((o) => o.op)).toEqual(['create'])
    expect(ops(block, { eventId: 'e', calendarId: 'study' }).ops.map((o) => o.op)).toEqual(['update'])
    expect(ops(undefined, { eventId: 'e', calendarId: 'study' }).ops.map((o) => o.op)).toEqual(['delete'])
    expect(ops(undefined).ops).toEqual([])
  })

  it('never writes to a protected calendar', () => {
    expect(ops({ ...block, calendarName: 'Birthdays' })).toMatchObject({ ops: [], problem: expect.stringContaining('protected') })
    expect(ops(undefined, { eventId: 'e', calendarId: 'bday' }).ops).toEqual([])
  })

  it('refuses a new event in a protected or read-only calendar', () => {
    const ev = { calendarId: 'study', title: 'Dentist', start: '2026-11-09T09:00:00', end: '2026-11-09T10:00:00' }
    expect(newEventProblem(ev, calendars, prefs)).toBeNull()
    expect(newEventProblem({ ...ev, calendarId: 'bday' }, calendars, prefs)).toContain('protected')
    expect(newEventProblem({ ...ev, calendarId: 'ro' }, calendars, prefs)).toContain('read-only')
    expect(newEventProblem({ ...ev, end: ev.start }, calendars, prefs)).toContain('end')
  })

  it('repeats a new event by rule, a weekday one only from a weekday', () => {
    const saturday = { calendarId: 'study', title: 'Standup', start: '2026-11-14T09:00:00', end: '2026-11-14T09:15:00', repeat: 'weekdays' }
    expect(newEventProblem(saturday, calendars, prefs)).toContain('weekday')
    expect(newEventProblem({ ...saturday, repeat: 'weekly' }, calendars, prefs)).toBeNull()
    expect(newEventProblem({ ...saturday, repeat: 'hourly' }, calendars, prefs)).toContain('repeat')
    expect(rrule('weekdays')).toBe('RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR')
    expect(rrule({ frequency: 'weekly', interval: 2 })).toBe('RRULE:FREQ=WEEKLY;INTERVAL=2')
    expect(newEventProblem({ ...saturday, repeat: { frequency: 'weekly', interval: 2 } }, calendars, prefs)).toBeNull()
    expect(newEventProblem({ ...saturday, repeat: { frequency: 'weekly', interval: 0 } }, calendars, prefs)).toContain('repeat')
  })
})

it('sends the earlier proposal along with a follow-up wish', () => {
  const prompt = wishPrompt('and keep Friday free', prefs, now, [], { said: ['light week'], wish: { summary: 'Light week', strategy: 'light', limits: [], hours: [], focus: [] } })
  expect(prompt).toContain('"""light week"""')
  expect(prompt).toContain('"strategy":"light"')
})

describe('task statuses', () => {
  const md = '## Work\n- [ ] Plain\n- [/] Started\n- [-] Dropped\n- [x] Finished\n- [ ] Weekly repeat:weekly due:2026-11-09\n'
  const parse = (text: string) => parseTasks(text, 'x.md', prefs.categories, now).tasks

  it('reads the four checkbox marks; done and canceled are closed', () => {
    expect(parse(md).slice(0, 4).map((t) => [t.status, t.done])).toEqual([['todo', false], ['doing', false], ['canceled', true], ['done', true]])
  })

  it('changes only the mark of the one line', () => {
    const next = patchTask(md, 'x.md', parse(md)[0].id, { status: 'doing' }, prefs.categories, now)
    expect(next).toBe(md.replace('- [ ] Plain', '- [/] Plain'))
  })

  it('adds the next occurrence when a started repeating task is checked off, and not when canceled', () => {
    const started = md.replace('- [ ] Weekly', '- [/] Weekly')
    const id = parse(started)[4].id
    expect(parse(patchTask(started, 'x.md', id, { done: true }, prefs.categories, now))).toHaveLength(6)
    expect(parse(patchTask(started, 'x.md', id, { status: 'canceled' }, prefs.categories, now))).toHaveLength(5)
  })

  it('archives canceled tasks with the done ones', () => {
    expect(takeDone(md, 'x.md', prefs.categories, now).taken.flatMap((t) => t.lines)).toEqual(['- [-] Dropped', '- [x] Finished'])
  })

  it('groups the board and says what a drop changes', () => {
    const columns = groupTasks(parse(md), 'status', [], true)
    expect(columns.map((c) => c.tasks.length)).toEqual([2, 1, 1, 1])
    // Hidden: the done and canceled columns stay as drop targets and say how many they leave out.
    expect(groupTasks(parse(md), 'status', [], false).map((c) => [c.tasks.length, c.hidden])).toEqual([[2, 0], [1, 0], [0, 1], [0, 1]])
    expect(dropPatch('status', 'doing')).toEqual({ status: 'doing' })
    expect(dropPatch('area', 'thesis')).toBeNull()
  })
})
