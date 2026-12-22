import { parseTokens } from '../electron/main/vault/tokens'
import { expect, it } from 'vitest'
import { chatPrompt, isChatShortcut } from '../src/lib/assistantChat'

it('preserves recent conversation and drops the oldest turns when the prompt is too long', () => {
  const turns = [{ question: 'Old question', answer: 'x'.repeat(24_000) }, { question: 'Recent question', answer: 'Recent answer' }]
  expect(JSON.parse(chatPrompt(turns, 'Follow up', 'Home'))).toEqual({
    history: [{ user: 'Recent question', assistant: 'Recent answer' }],
    context: 'Home',
    question: 'Follow up'
  })
})

it('uses only an unmodified Command-J press to toggle chat', () => {
  const key = { key: 'j', metaKey: true, shiftKey: false, ctrlKey: false, altKey: false, repeat: false }
  expect(isChatShortcut(key)).toBe(true)
  expect(isChatShortcut({ ...key, metaKey: false })).toBe(false)
  expect(isChatShortcut({ ...key, shiftKey: true })).toBe(false)
  expect(isChatShortcut({ ...key, repeat: true })).toBe(false)
})

it('extracts a clean proposal title, deadline and priority from task text', () => {
  const text = 'Send $x^2$ worksheet ~30m by 31/12 tz:Europe/Zurich !high @asap repeat:weekly postpone:2026-12-23'
  expect(parseTokens(text, new Date(2026, 11, 21))).toMatchObject({
    title: 'Send $x^2$ worksheet',
    due: '2026-12-31',
    dueZone: 'Europe/Zurich',
    priority: 'high'
  })
  expect(parseTokens('Write notes due:2026-12-29', new Date(2026, 11, 21))).toMatchObject({
    title: 'Write notes',
    due: '2026-12-29'
  })
})
