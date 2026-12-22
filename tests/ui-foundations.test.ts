import { describe, expect, it } from 'vitest'
import { appearanceOf } from '../shared/appearance'
import { areaHues } from '../src/lib/areaColor'
import { mathText } from '../src/lib/math'
import { parseSegments } from '../src/lib/mdparse'

describe('math in Markdown and task text', () => {
  const render = (text: string) => mathText(text, (plain) => plain)

  it('renders inline math with tight delimiters', () => {
    expect(render('Solve $x^2$')).toContain('class="katex"')
    expect(render('$ x$ and $y $')).toBe('$ x$ and $y $')
  })

  it('leaves money, escaped dollars and code alone', () => {
    expect(render('$5 and $10')).toBe('$5 and $10')
    expect(render(String.raw`\$x$`)).toBe('$x$')
    expect(render('`$x$`')).toBe('`$x$`')
    expect(parseSegments('```\n$$x$$\n```')[0].blocks[0].kind).toBe('code')
  })

  it('separates single-line and multiline display formulas from paragraphs', () => {
    const segments = parseSegments('Before\n$$x^2$$\n$$\n- x + y\n$$\nAfter')
    expect(segments.flatMap((segment) => segment.blocks)).toEqual([
      { kind: 'para', lines: ['Before'] },
      { kind: 'math', tex: 'x^2' },
      { kind: 'math', tex: '- x + y' },
      { kind: 'para', lines: ['After'] }
    ])
  })
})

describe('area hues', () => {
  it('reserves explicit choices and slate, then assigns available hues in order', () => {
    const hues = areaHues([{ key: 'one' }, { key: 'two', hue: 'blue' }, { key: 'three' }])
    expect([...hues]).toEqual([['none', 'slate'], ['two', 'blue'], ['one', 'violet'], ['three', 'pink']])
  })

  it('cycles after using all eight automatic hues', () => {
    const hues = areaHues(Array.from({ length: 9 }, (_, index) => ({ key: String(index) })))
    expect(hues.get('8')).toBe('blue')
  })
})

describe('appearance settings', () => {
  it('uses System for older settings and invalid values, and respects explicit themes', () => {
    expect([undefined, 'sepia', 'system', 'light', 'dark'].map(appearanceOf))
      .toEqual(['system', 'system', 'system', 'light', 'dark'])
  })
})
