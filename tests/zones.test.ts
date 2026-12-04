import { afterEach, describe, expect, it, vi } from 'vitest'
import { localISO } from '../shared/time'
import { deadlineEnd, dueDay, isOverdue } from '../shared/deadline'
import { editTokens, parseTokens } from '../electron/main/vault/tokens'
import { aheadOf, clockIn, clockNow, instantIn, legacyToUtc, rewall, setTrips, toUtc, toWall, zoneColumns, zoneOn } from '../shared/zones'
import { hasNaiveTimes, parseWeekly, serializeWeekly } from '../electron/main/vault/weekly'

const at = (wall: string, zone: string) => instantIn(wall, zone).toISOString().slice(0, 16)
const inZone = (zone: string) => (process.env.TZ = zone)
afterEach(() => {
  inZone('Europe/Zurich')
  setTrips([])
  vi.useRealTimers()
})

describe('time zones', () => {
  it('follows each zone\'s rules, summer time and odd offsets included', () => {
    expect(at('2026-11-23T09:00:00', 'Europe/Zurich')).toBe('2026-11-23T08:00')
    expect(at('2026-07-01T09:00:00', 'Europe/Zurich')).toBe('2026-07-01T07:00')
    // Brazil has had no summer time since 2019, but had it before.
    expect(at('2026-01-15T09:00:00', 'America/Sao_Paulo')).toBe('2026-01-15T12:00')
    expect(at('2018-01-15T09:00:00', 'America/Sao_Paulo')).toBe('2018-01-15T11:00')
    expect(at('2026-01-15T09:00:00', 'Asia/Kathmandu')).toBe('2026-01-15T03:15')
    expect(at('2026-01-15T09:00:00', 'Australia/Lord_Howe')).toBe('2026-01-14T22:00')
  })

  it('settles the hour that happens twice and the one that never happens', () => {
    expect(at('2026-10-25T02:30:00', 'Europe/Zurich')).toBe('2026-10-25T00:30')
    expect(at('2026-03-29T02:30:00', 'Europe/Zurich')).toBe('2026-03-29T01:30')
    for (const wall of ['2026-10-25T02:30:00', '2026-03-29T02:30:00']) expect(instantIn(wall, 'Europe/Zurich').getTime()).toBe(new Date(wall).getTime())
  })

  it('keeps both passes through the repeated hour apart, through a rewrite', () => {
    const first = toWall('2026-10-25T00:30:00Z')
    const second = toWall('2026-10-25T01:30:00Z')
    expect(first).toBe('2026-10-25T02:30:00')
    expect(second).toBe('2026-10-25T02:30:00+01:00')
    expect([toUtc(first), toUtc(second)]).toEqual(['2026-10-25T00:30:00Z', '2026-10-25T01:30:00Z'])
    expect(localISO(new Date('2026-10-25T01:30:00Z'))).toBe(second)
  })

  it('stores weekly times as UTC and shows them where you are, moving the date when it changes', () => {
    const entry = { blockId: 'b', date: '2026-11-23', category: 'work', title: 't', start: '2026-11-23T01:00:00', plannedMin: 60, actualMin: 60, status: 'done' as const }
    const week = { week: '2026-W48', log: [entry], pins: [] }
    const text = serializeWeekly(week, [], true)
    expect(text).toContain('2026-11-23T00:00:00Z')
    expect(hasNaiveTimes(text)).toBe(false)
    expect(parseWeekly(text, week.week)).toEqual(week)
    inZone('America/Sao_Paulo')
    expect(parseWeekly(text, week.week).log[0]).toMatchObject({ start: '2026-11-22T21:00:00', date: '2026-11-22' })
  })

  it('reads old zone-less times by where they were written', () => {
    const history = { zone: 'Europe/Zurich', until: '2026-02-10', after: 'America/Sao_Paulo' }
    expect(legacyToUtc('2026-02-10T09:00:00', history)).toBe('2026-02-10T08:00:00Z')
    expect(legacyToUtc('2026-02-11T09:00:00', history)).toBe('2026-02-11T12:00:00Z')
  })

  it('gives another zone\'s clock for an hour here, with the date shift and the season\'s difference', () => {
    inZone('America/Sao_Paulo')
    expect(clockIn('Europe/Zurich', new Date('2026-12-03T21:00:00'))).toEqual({ time: '01:00', dayShift: 1 })
    expect(clockIn('Asia/Kolkata', new Date('2026-12-03T09:00:00'))).toEqual({ time: '17:30', dayShift: 0 })
    expect([aheadOf('Europe/Zurich', new Date('2027-03-27T12:00:00')), aheadOf('Europe/Zurich', new Date('2027-03-29T12:00:00'))]).toEqual([240, 300])
  })

  it('keeps labels with their zones when the computer moves', () => {
    const zones = [{ zone: 'America/Sao_Paulo', label: 'Home' }, { zone: 'Europe/Zurich', label: 'Office' }, { zone: 'Asia/Kolkata', label: '' }]
    const labels = (here: string) => {
      const c = zoneColumns(zones, here)
      return [...c.extra.map((z) => z.label), `main ${c.own.label}`]
    }
    expect(labels('America/Sao_Paulo')).toEqual(['Office', 'Kolkata', 'main Home'])
    expect(labels('Europe/Zurich')).toEqual(['Home', 'Kolkata', 'main Office'])
    // The system may report a renamed zone by its old name.
    expect(labels('Asia/Calcutta')).toEqual(['Home', 'Office', 'main Kolkata'])
    // Somewhere else: nothing is lost, the city here is the main column.
    expect(labels('Asia/Tokyo')).toEqual(['Home', 'Office', 'Kolkata', 'main Tokyo'])
  })

  it('ends a deadline at midnight in its zone', () => {
    inZone('America/Sao_Paulo')
    const zurich = { due: '2027-01-31', dueEnd: deadlineEnd('2027-01-31', 'Europe/Zurich') }
    expect(zurich.dueEnd).toBe('2027-01-31T20:00:00')
    expect([isOverdue(zurich, new Date('2027-01-31T19:59').getTime()), isOverdue(zurich, new Date('2027-01-31T20:00').getTime())]).toEqual([false, true])
    expect(deadlineEnd('2027-01-31', 'America/Sao_Paulo')).toBeUndefined()
    inZone('Europe/Zurich')
    // A zone behind this one pushes the last moment into the next morning, still dated by the day it can be done on.
    const brazil = { due: '2027-01-31', dueEnd: deadlineEnd('2027-01-31', 'America/Sao_Paulo') }
    expect([brazil.dueEnd, dueDay(brazil)]).toEqual(['2027-02-01T04:00:00', '2027-02-01'])
  })

  it('reads and writes tz: only next to a deadline', () => {
    const today = new Date('2026-12-03T12:00')
    expect(parseTokens('Submit due:2027-01-31 tz:Europe/Zurich', today)).toMatchObject({ title: 'Submit', dueZone: 'Europe/Zurich' })
    expect(parseTokens('Fix tz:Europe/Zurich bug', today).title).toBe('Fix tz:Europe/Zurich bug')
    expect(parseTokens('x due:2027-01-31 tz:Nowhere/Town', today).dueZone).toBeUndefined()
    expect(editTokens('Submit due:2027-01-31 tz:Europe/Zurich ~2h', { due: null }, today)).toBe('Submit ~2h')
    expect(editTokens('Submit due:2027-01-31', { dueZone: 'Europe/Zurich' }, today)).toBe('Submit due:2027-01-31 tz:Europe/Zurich')
    expect(editTokens('Submit due:2027-01-31 tz:Europe/Zurich', { title: 'Hand in' }, today)).toBe('Hand in due:2027-01-31 tz:Europe/Zurich')
  })
})

describe('planned trips', () => {
  const home = () => {
    inZone('America/Sao_Paulo')
    vi.useFakeTimers({ now: new Date('2027-02-01T12:00:00') })
    setTrips([{ from: '2027-02-10', zone: 'Europe/Zurich' }, { from: '2027-02-24', zone: 'America/Sao_Paulo' }])
  }

  it('reads and writes each coming date in its zone, today and the past in the computer\'s', () => {
    home()
    expect(['2027-02-01', '2027-02-09', '2027-02-10', '2027-02-23', '2027-02-24'].map((d) => zoneOn(d))).toEqual(['America/Sao_Paulo', 'America/Sao_Paulo', 'Europe/Zurich', 'Europe/Zurich', 'America/Sao_Paulo'])
    expect(toUtc('2027-02-09T09:00:00')).toBe('2027-02-09T12:00:00Z')
    expect(toUtc('2027-02-11T09:00:00')).toBe('2027-02-11T08:00:00Z')
    expect(toWall('2027-02-11T08:00:00Z')).toBe('2027-02-11T09:00:00')
  })

  it('keeps the moment in the hours that fall on two dates or on none', () => {
    home()
    expect(toWall('2027-02-10T01:00:00Z')).toBe('2027-02-10T02:00:00')
    const between = toWall('2027-02-24T01:00:00Z')
    expect(toUtc(between)).toBe('2027-02-24T01:00:00Z')
  })

  it('rewrites held times when trips change or a trip\'s date arrives', () => {
    home()
    const before = clockNow()
    setTrips([])
    expect(rewall('2027-02-11T09:00:00', before)).toBe('2027-02-11T05:00:00')
    setTrips(before.trips)
    // The date arrived with the computer still at home: the same moment, on the home clock.
    vi.setSystemTime(new Date('2027-02-11T01:00:00'))
    expect(rewall('2027-02-11T09:00:00', before)).toBe('2027-02-11T05:00:00')
  })

  it('ends a zoned deadline on the clock of its date', () => {
    home()
    expect(deadlineEnd('2027-02-05', 'Europe/Zurich')).toBe('2027-02-05T20:00:00')
    expect(deadlineEnd('2027-02-12', 'Europe/Zurich')).toBeUndefined()
  })
})
