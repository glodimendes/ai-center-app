import { describe, expect, it } from 'vitest'
import { assistantSettings, assistantTick } from '../shared/schedule'

const at = (hour: number, minute = 0) => new Date(2026, 11, 21, hour, minute).getTime()

describe('daily assistant slots', () => {
  it.each([[7, 'morning'], [14, 'afternoon'], [19, 'evening']] as const)('selects the %s:00 slot once', (hour, id) => {
    const schedule = assistantSettings()
    expect(assistantTick(schedule, at(hour - 1), at(hour), at(6))).toEqual([
      { id, at: at(hour), due: true, note: undefined }
    ])
    expect(assistantTick(schedule, at(hour), at(hour, 1), at(6))).toEqual([])
  })

  it('skips old slots after sleep and does not catch up on restart even within the grace window', () => {
    const schedule = assistantSettings()
    expect(assistantTick(schedule, at(6), at(14, 2), at(6))).toMatchObject([
      { id: 'afternoon', due: true }, { id: 'morning', due: false }
    ])
    expect(assistantTick(schedule, at(6), at(14, 2), at(14, 1))).toMatchObject([
      { id: 'afternoon', due: false }, { id: 'morning', due: false }
    ])
  })

  it('uses edited times, skips paused slots and ignores disabled slots', () => {
    const schedule = assistantSettings()
    schedule.slots.morning.time = '09:00'
    schedule.slots.afternoon.enabled = false
    schedule.paused = true
    expect(assistantTick(schedule, at(6), at(9), at(6))).toMatchObject([{ id: 'morning', due: false, note: 'Skipped: paused.' }])
    expect(assistantTick(schedule, at(13), at(14), at(6))).toEqual([])
  })
})
