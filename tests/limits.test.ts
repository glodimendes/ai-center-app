import { describe, expect, it } from 'vitest'
import { claudeCli } from '../electron/main/ai/engines/claude-cli'
import { codexCli, codexLimits } from '../electron/main/ai/engines/codex-cli'

describe('limit reports from the CLIs', () => {
  it('Claude: utilization is a fraction, windows come from unifiedWindows', () => {
    const ev = claudeCli.parse({ type: 'rate_limit_event', rate_limit_info: { unifiedWindows: { five_hour: { utilization: 0.17, resetsAt: 1795311600 }, seven_day: { utilization: 0.32, resetsAt: 1795622400 } } } })
    expect(ev).toEqual([{ type: 'limits', limits: { fiveHour: { usedPct: 17, resetsAt: new Date(1795311600 * 1000).toISOString() }, weekly: { usedPct: 32, resetsAt: new Date(1795622400 * 1000).toISOString() } } }])
    expect(claudeCli.parse({ type: 'rate_limit_event', rate_limit_info: {} })).toEqual([{ type: 'limits', limits: { fiveHour: undefined, weekly: undefined } }])
  })
  it('Codex: primary is 5 h, secondary is weekly, percent as reported', () => {
    expect(codexLimits({ primary: { used_percent: 1, window_minutes: 300, resets_at: 1793753865 }, secondary: { used_percent: 20, window_minutes: 10080, resets_at: 1794158000 } })).toEqual({
      fiveHour: { usedPct: 1, resetsAt: new Date(1793753865 * 1000).toISOString() },
      weekly: { usedPct: 20, resetsAt: new Date(1794158000 * 1000).toISOString() }
    })
    expect(codexLimits(null)).toEqual({})
    const ev = codexCli.parse({ msg: { type: 'token_count', rate_limits: { primary: { used_percent: 5, window_minutes: 300, resets_at: 1793753865 } } } })
    expect(ev[0]).toMatchObject({ type: 'limits', limits: { fiveHour: { usedPct: 5 } } })
  })
})
