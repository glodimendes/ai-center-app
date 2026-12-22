import { describe, expect, it } from 'vitest'
import { DEFAULT_HOME, HOME_LAYOUT_TEXT, briefSuggestions, focusKey, parseHome, sourceKey } from '@shared/home'

describe('home layout', () => {
  it('reads the shipped file as the default layout, ignoring its examples', () => {
    expect(parseHome(HOME_LAYOUT_TEXT).map((s) => (s.kind === 'brief' ? s.match : s.kind))).toEqual(['now', 'triage', 'priorities', 'email', 'temporary inbox'])
  })

  it('keeps order and titles, and always has the triage list', () => {
    expect(parseHome('- source: Email Triage | To answer\n* brief: Calendar\n- nonsense\n')).toEqual([{ kind: 'triage' }, { kind: 'source', source: 'Email Triage', title: 'To answer' }, { kind: 'brief', match: 'calendar' }])
  })

  it('keeps the strip optional in legacy layouts', () => {
    expect(parseHome('- triage\n- brief: Email')).toEqual([{ kind: 'triage' }, { kind: 'brief', match: 'email' }])
  })

  it('takes distinct pending inbox suggestions from the brief independently of layout', () => {
    expect(briefSuggestions([
      { title: 'Email', body: '- Outside the inbox' },
      { title: 'Temporary Inbox', body: '- [ ] Send the form\n- Send the form\n- None.\n- [x] Completed\n- Nonetheless, follow up' }
    ])).toEqual(['Send the form', 'Nonetheless, follow up'])
  })

  it('matches formatted priorities to task titles', () => {
    expect(focusKey('2. [x] **[Send the form](notes/form.md)**')).toBe(focusKey('Send the form'))
    expect(focusKey('- [[notes/form|Send the form]]')).toBe(focusKey('Send the form'))
  })

  it('falls back to the default and matches a source however it is spelled', () => {
    expect(parseHome(null)).toBe(DEFAULT_HOME)
    expect(parseHome('# notes only')).toBe(DEFAULT_HOME)
    expect(sourceKey('Email Triage')).toBe(sourceKey('email-triage'))
  })
})
