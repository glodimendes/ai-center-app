import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { returnTarget, trapIndex } from '../src/lib/focusTrap'

describe('modal focus', () => {
  it('wraps Tab at the ends and leaves the steps between to the browser', () => {
    expect(trapIndex(3, 2, false)).toBe(0)
    expect(trapIndex(3, 0, true)).toBe(2)
    expect(trapIndex(3, 1, false)).toBeNull()
    expect(trapIndex(3, 1, true)).toBeNull()
  })

  it('brings focus in from the dialog itself or from outside, and keeps it with nothing to focus', () => {
    expect(trapIndex(3, -1, false)).toBe(0)
    expect(trapIndex(3, -1, true)).toBe(2)
    expect(trapIndex(0, -1, false)).toBe(-1)
  })

  it('returns focus to the opener, or to the fallback when the opener is gone', () => {
    const opener = { isConnected: true }
    const fallback = { isConnected: true }
    expect(returnTarget([opener, fallback])).toBe(opener)
    opener.isConnected = false
    expect(returnTarget([opener, fallback])).toBe(fallback)
    expect(returnTarget([opener, null])).toBeUndefined()
  })
})

describe('text contrast', () => {
  const css = readFileSync('src/styles.css', 'utf8')
  const tokens = (block: string) => Object.fromEntries([...block.matchAll(/--color-([\w-]+): (#[0-9a-f]{6});/g)].map((m) => [m[1], m[2]]))
  const light = tokens(css.slice(css.indexOf('@theme'), css.indexOf(':root {')))
  const dark = { ...light, ...tokens(css.slice(css.indexOf(":root[data-theme='dark']"), css.indexOf('html, body'))) }
  const luminance = (hex: string) =>
    [1, 3, 5].reduce((sum, at, i) => {
      const c = parseInt(hex.slice(at, at + 2), 16) / 255
      return sum + [0.2126, 0.7152, 0.0722][i] * (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
    }, 0)
  const ratio = (a: string, b: string) => {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
    return (hi + 0.05) / (lo + 0.05)
  }

  it.each([['light', light], ['dark', dark]])('is at least 4.5:1 on every surface in the %s theme', (_, t) => {
    const low = ['ink', 'muted', 'faint', 'accent', 'danger', 'warn', 'ok'].flatMap((fg) =>
      ['bg', 'panel', 'raised', 'sunken', 'sidebar', 'panel-side', 'block'].filter((bg) => ratio(t[fg], t[bg]) < 4.5).map((bg) => `${fg} on ${bg}`))
    expect(low).toEqual([])
    expect(ratio('#ffffff', t['accent-btn'])).toBeGreaterThanOrEqual(4.5)
  })
})
