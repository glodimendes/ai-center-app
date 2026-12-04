import { describe, expect, it } from 'vitest'
import { DEFAULT_HOME, HOME_LAYOUT_TEXT, parseHome, sourceKey } from '@shared/home'

describe('home layout', () => {
  it('reads the shipped file as the default layout, ignoring its examples', () => {
    expect(parseHome(HOME_LAYOUT_TEXT).map((s) => (s.kind === 'brief' ? s.match : s.kind))).toEqual(['now', 'triage', 'priorities', 'email', 'temporary inbox'])
  })

  it('keeps order and titles, and always has the triage list', () => {
    expect(parseHome('- source: Email Triage | To answer\n* brief: Calendar\n- nonsense\n')).toEqual([{ kind: 'triage' }, { kind: 'source', source: 'Email Triage', title: 'To answer' }, { kind: 'brief', match: 'calendar' }])
  })

  it('falls back to the default and matches a source however it is spelled', () => {
    expect(parseHome(null)).toBe(DEFAULT_HOME)
    expect(parseHome('# notes only')).toBe(DEFAULT_HOME)
    expect(sourceKey('Email Triage')).toBe(sourceKey('email-triage'))
  })
})
