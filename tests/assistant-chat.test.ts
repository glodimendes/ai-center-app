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
