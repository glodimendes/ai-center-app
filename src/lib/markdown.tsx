import { useState, type ReactNode } from 'react'
import { proseInWords } from '@shared/tokens'
import { renderMath } from './math'
import { MATH_INLINE_SOURCE, parseSegments, type Block, type Item } from './mdparse'

export interface MdOptions {
  /** Opens a vault file: `[[note]]` and relative `*.md` links become buttons that call this. */
  onOpenDoc?: (path: string) => void
}

/** `**bold**`, `*italic*`, `` `code` ``, [links](url) and `[[vault notes]]` inside one line of text. */
export function inline(text: string, key = '', opts: MdOptions = {}): ReactNode[] {
  const out: ReactNode[] = []
  const re = new RegExp(String.raw`\*\*[^*]+\*\*|\x60[^\x60]+\x60|\[\[[^\]]+\]\]|\*[^*\s][^*]*\*|\[[^\]]+\]\([^)\s]+\)` + '|' + MATH_INLINE_SOURCE, 'g')
  let last = 0
  let m: RegExpExecArray | null
  let i = 0
  const today = new Date()
  const doc = (label: string, path: string, k: string) =>
    opts.onOpenDoc ? (
      <button key={k} onClick={() => opts.onOpenDoc!(path)} className="text-accent underline underline-offset-2 decoration-dotted hover:decoration-solid">
        {label}
      </button>
    ) : (
      <span key={k} className="text-accent">{label}</span>
    )
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(proseInWords(text.slice(last, m.index), today))
    const t = m[0]
    const k = `${key}${i++}`
    if (t === '\\$') out.push('$')
    else if (t.startsWith('$')) out.push(<span key={k} dangerouslySetInnerHTML={{ __html: renderMath(t.slice(1, -1)) }} />)
    else if (t.startsWith('**')) out.push(<strong key={k}>{inline(t.slice(2, -2), k, opts)}</strong>)
    else if (t.startsWith('`')) out.push(<code key={k} className="px-1 py-0.5 rounded bg-sunken text-[0.9em] font-mono">{t.slice(1, -1)}</code>)
    else if (t.startsWith('[[')) {
      const name = t.slice(2, -2).split('|')[0].trim()
      out.push(doc(t.slice(2, -2).split('|').pop()!.trim(), /\.\w+$/.test(name) && !/^(task|event|mail):/.test(name) ? name : `${name}.md`, k))
    } else if (t.startsWith('[')) {
      const [, label, url] = t.match(/\[([^\]]+)\]\(([^)]+)\)/)!
      if (/^https?:\/\//.test(url)) out.push(<a key={k} href={url} target="_blank" rel="noreferrer" className="text-accent underline underline-offset-2">{label}</a>)
      else if (/\.md$/i.test(url) && !url.includes(':')) out.push(doc(label, url.replace(/^\.?\//, ''), k))
      else out.push(label)
    } else out.push(<em key={k}>{inline(t.slice(1, -1), k, opts)}</em>)
    last = m.index + t.length
  }
  if (last < text.length) out.push(proseInWords(text.slice(last), today))
  return out
}

function CodeBlock({ code }: { code: string }) {
  const [done, setDone] = useState(false)
  return (
    <div className="relative group/code">
      <button
        onClick={() => {
          void navigator.clipboard?.writeText(code)
          setDone(true)
          setTimeout(() => setDone(false), 1200)
        }}
        className="absolute top-2 right-2 text-[11px] px-2 py-0.5 rounded-md bg-panel border border-line text-muted opacity-0 group-hover/code:opacity-100 focus-visible:opacity-100"
      >
        {done ? 'Copied' : 'Copy'}
      </button>
      <pre className="rounded-xl bg-sunken px-4 py-3 text-[13px] leading-relaxed font-mono overflow-x-auto whitespace-pre">{code}</pre>
    </div>
  )
}

function Items({ items, ordered, k, opts }: { items: Item[]; ordered: boolean; k: string; opts: MdOptions }) {
  const L = ordered ? 'ol' : 'ul'
  return (
    <L {...(ordered ? { start: items[0].num ?? 1 } : {})} className={ordered ? 'list-decimal pl-6 space-y-1' : 'pl-1 space-y-1'}>
      {items.map((it, j) => (
        <li key={j} className={it.check !== undefined || !ordered ? 'flex gap-2.5 list-none' : undefined}>
          {it.check !== undefined && <span className={`shrink-0 mt-[5px] w-4 h-4 rounded border grid place-items-center text-[10px] ${it.check ? 'bg-accent-btn border-accent-btn text-white' : 'border-faint'}`}>{it.check ? '✓' : ''}</span>}
          {it.check === undefined && !ordered && <span className="shrink-0 mt-[calc(0.5lh-2px)] w-1 h-1 rounded-full bg-faint" />}
          <div className="min-w-0 flex-1">
            <span className={it.check ? 'text-muted line-through' : undefined}>{inline(it.text, `${k}${j}`, opts)}</span>
            {it.children.length > 0 && (
              <div className="mt-1">
                <Items items={it.children} ordered={it.children[0].ordered} k={`${k}${j}`} opts={opts} />
              </div>
            )}
          </div>
        </li>
      ))}
    </L>
  )
}

function BlockView({ block, k, opts }: { block: Block; k: string; opts: MdOptions }) {
  switch (block.kind) {
    case 'math':
      return <div className="math-block" dangerouslySetInnerHTML={{ __html: renderMath(block.tex, true) }} />
    case 'code':
      return <CodeBlock code={block.code} />
    case 'heading':
      return <div className={block.level <= 2 ? 'text-[17px] font-semibold mt-1' : block.level === 3 ? 'text-[15.5px] font-semibold' : 'text-[14px] font-semibold text-muted'}>{inline(block.text, k, opts)}</div>
    case 'quote':
      return (
        <blockquote className="border-l-2 border-line pl-4 text-muted">
          {block.lines.map((q, j) => (
            <div key={j}>{inline(q, `${k}${j}`, opts)}</div>
          ))}
        </blockquote>
      )
    case 'table':
      return (
        <div className="overflow-x-auto rounded-xl border border-line">
          <table className="w-full text-[13.5px] border-collapse">
            <thead className="bg-sunken text-left">
              <tr>
                {block.head.map((h, j) => (
                  <th key={j} className="px-3 py-2 font-semibold whitespace-nowrap">{inline(h, `${k}h${j}`, opts)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {block.rows.map((r, ri) => (
                <tr key={ri} className="border-t border-line/70">
                  {r.map((c, ci) => (
                    <td key={ci} className="px-3 py-2 align-top">{inline(c, `${k}${ri}${ci}`, opts)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )
    case 'item':
      return <Items items={[block.item]} ordered={block.item.ordered} k={k} opts={opts} />
    case 'para':
      return (
        <p>
          {block.lines.map((t, j) => (
            <span key={j}>
              {j > 0 && <br />}
              {inline(t, `${k}${j}`, opts)}
            </span>
          ))}
        </p>
      )
  }
}

/**
 * A Markdown subset for text written by AI tools: paragraphs, headings, nested bullet / numbered / checkbox lists, tables, block quotes,
 * code fences with a copy button, inline emphasis and vault links. Built as React nodes with formula markup generated by KaTeX in untrusted mode.
 */
export function Markdown({ text, onOpenDoc }: { text: string } & MdOptions) {
  const opts: MdOptions = { onOpenDoc }
  // Segments split a list into one block per top-level item; for display, adjacent items join one list again so they sit tight.
  const groups: (Block | { kind: 'items'; items: Item[]; ordered: boolean })[] = []
  for (const b of parseSegments(text).flatMap((seg) => seg.blocks)) {
    const last = groups[groups.length - 1]
    if (b.kind === 'item' && last?.kind === 'items' && last.ordered === b.item.ordered) last.items.push(b.item)
    else groups.push(b.kind === 'item' ? { kind: 'items', items: [b.item], ordered: b.item.ordered } : b)
  }
  return (
    <div className="space-y-2.5">
      {groups.map((g, gi) => (g.kind === 'items' ? <Items key={gi} items={g.items} ordered={g.ordered} k={`g${gi}`} opts={opts} /> : <BlockView key={gi} block={g} k={`g${gi}`} opts={opts} />))}
    </div>
  )
}
