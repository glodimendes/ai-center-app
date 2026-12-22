import katex from 'katex'
import { MATH_INLINE_SOURCE } from './mdparse'

export function renderMath(tex: string, displayMode = false): string {
  const html = katex.renderToString(tex, { displayMode, throwOnError: false, trust: false, maxSize: 10, maxExpand: 1000, strict: 'ignore' })
  return displayMode ? html : `<span class="math-inline">${html}</span>`
}

export function mathText(text: string, plain: (text: string) => string): string {
  if (!text.includes('$')) return plain(text)
  const tokens = new RegExp('`+[^`]+?`+|' + MATH_INLINE_SOURCE, 'g')
  let end = 0
  let html = ''
  for (const match of text.matchAll(tokens)) {
    const token = match[0]
    html += plain(text.slice(end, match.index))
    if (token.startsWith('`')) html += plain(token)
    else if (token.startsWith('\\')) html += '$'
    else html += renderMath(token.slice(1, -1))
    end = match.index + token.length
  }
  return html + plain(text.slice(end))
}
