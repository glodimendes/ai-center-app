import { afterEach, expect, it, vi } from 'vitest'
import { Approval } from '../electron/main/executor/approvals'

afterEach(() => vi.useRealTimers())

it('binds all nested fields and preserves array order', () => {
  const payload = { account: 'test@example.invalid', changes: [{ title: 'First' }, { title: 'Second' }] }
  const grant = new Approval(payload)
  expect(grant.consume({ ...payload, changes: [...payload.changes].reverse() })).toBe(false)
  expect(grant.consume({ ...payload, account: 'other@example.invalid' })).toBe(false)
  expect(grant.consume({ changes: payload.changes, account: payload.account })).toBe(true)
  expect(grant.consume(payload)).toBe(false)
})

it('expires at the ten minute boundary', () => {
  vi.useFakeTimers()
  const grant = new Approval({ body: 'Reply' })
  vi.advanceTimersByTime(10 * 60_000)
  expect(grant.consume({ body: 'Reply' })).toBe(false)
})
