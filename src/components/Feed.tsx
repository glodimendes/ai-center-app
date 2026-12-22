import { areaColor } from '@/lib/areaColor'
import { useEffect, useState, type ReactNode } from 'react'
import { Check, ChevronDown, ChevronRight, FileText, Inbox, Plus, X } from 'lucide-react'
import { RateBar } from './Rate'
import { defaultSection, type Proposal, type ResultItem } from '@shared/feed'
import type { Task } from '@shared/types'
import { dueDay, endClock, isOverdue } from '@shared/deadline'
import { api } from '@/lib/api'
import { act, useStore } from '@/store/app'
import { Markdown } from '@/lib/markdown'
import { cx, inlineMd, relDay } from '@/lib/util'
import { Button, Dot } from '@/components/ui'

type Item = { key: string; primary: () => void; remove: () => void }

/**
 * Home's triage list (or, with `card`, one source's results): tasks outside tools proposed, results they posted, deadlines that are here and tasks
 * that appeared in the todo file. j/k move, Enter takes the row's main action, x clears it.
 */
export function Feed({ due = [], results, card }: { due?: Task[]; results: ResultItem[]; card?: string }) {
  const s = useStore((st) => st.state)!
  const { openDoc, go } = useStore()
  // With `card`, this is one source's own card: its results only, and the keys stay with the triage list.
  const proposals = card ? [] : s.feed.proposals
  const fresh = card ? [] : s.newTaskIds.map((id) => s.vault.tasks.find((t) => t.id === id)).filter((t): t is Task => Boolean(t))
  const sections = s.vault.sections.map((x) => x.path)
  const [edits, setEdits] = useState<Record<string, { text?: string; section?: string }>>({})
  const [open, setOpen] = useState<Set<string>>(new Set())
  const [cursor, setCursor] = useState<string | null>(null)

  const sectionOf = (key: string, heading?: string) => sections.find((x) => x.join(' › ') === edits[key]?.section) ?? defaultSection(sections, heading)
  const toggle = (key: string) => setOpen((o) => new Set(o.has(key) ? [...o].filter((k) => k !== key) : [...o, key]))
  const accept = (p: Proposal) => {
    const section = sectionOf(p.id, p.heading)
    if (section) void act(api.feedAccept(p.id, edits[p.id]?.text ?? p.text, section), `Added to ${section.join(' › ')}`)
  }
  const clear = (r: ResultItem, status: 'done' | 'dismissed') => void act(api.feedResult(r.path, status))

  const items: Item[] = [
    ...proposals.map((p) => ({ key: p.id, primary: () => accept(p), remove: () => void act(api.feedDismiss(p.id)) })),
    ...results.map((r) => ({ key: r.path, primary: () => toggle(r.path), remove: () => clear(r, 'dismissed') })),
    // A deadline can't be cleared away with a key: Enter opens it in Tasks.
    ...due.map((t) => ({ key: `due ${t.id}`, primary: () => go('tasks'), remove: () => {} })),
    ...fresh.map((t) => ({ key: t.id, primary: () => void act(api.acknowledgeTasks([t.id])), remove: () => void act(api.acknowledgeTasks([t.id])) }))
  ]

  useEffect(() => {
    if (card) return
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      if (e.metaKey || e.ctrlKey || e.altKey || el.closest('input, textarea, select, button, [contenteditable]')) return
      const at = items.findIndex((i) => i.key === cursor)
      if (e.key === 'j' || e.key === 'k') {
        const next = items[Math.max(0, Math.min(items.length - 1, at + (e.key === 'j' ? 1 : -1)))]
        if (next) setCursor(next.key)
      } else if (at >= 0 && (e.key === 'Enter' || e.key === 'x')) {
        // The row goes away on most actions: the cursor moves to its neighbour.
        if (e.key === 'x') setCursor(items[at + 1]?.key ?? items[at - 1]?.key ?? null)
        e.key === 'x' ? items[at].remove() : items[at].primary()
      } else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const bySource = [...new Set(results.map((r) => r.source))].map((source) => ({ source, list: results.filter((r) => r.source === source) }))

  return (
    <section className="rounded-xl border border-line bg-panel shadow-sm px-[18px] py-4 min-w-0">
      <div className="flex items-center gap-2 mb-3">
        <span className="grid place-items-center w-7 h-7 rounded-lg bg-accent-soft text-accent">
          <Inbox size={14} />
        </span>
        <h2 className="text-[14px] font-semibold flex-1 min-w-0 truncate">{card ? `${card} · ${results.length}` : items.length ? `To triage · ${items.length}` : 'Nothing to triage'}</h2>
        {!card && items.length > 0 && <span className="text-[10.5px] text-faint @max-2xl:hidden">j / k to move · Enter · x to clear</span>}
      </div>

      {proposals.length > 0 && <Label>Proposed tasks</Label>}
      {proposals.map((p) => (
        <Row key={p.id} on={cursor === p.id}>
          <div className="flex flex-wrap items-center gap-2">
            <input
              value={edits[p.id]?.text ?? p.text}
              onChange={(e) => setEdits({ ...edits, [p.id]: { ...edits[p.id], text: e.target.value } })}
              onKeyDown={(e) => e.key === 'Enter' && accept(p)}
              className="flex-1 min-w-48 bg-transparent text-[13px] outline-none border-b border-transparent focus:border-accent"
            />
            <SectionSelect sections={sections} value={sectionOf(p.id, p.heading)} onChange={(v) => setEdits({ ...edits, [p.id]: { ...edits[p.id], section: v } })} />
            <Button kind="primary" onClick={() => accept(p)} disabled={!sections.length}>
              <Check size={12} /> Accept
            </Button>
            <Button kind="ghost" onClick={() => act(api.feedDismiss(p.id))} title="Dismiss">
              <X size={12} />
            </Button>
          </div>
          <div className="text-[11px] text-faint break-words">
            {[p.source, p.link].filter(Boolean).join(' · ')}
          </div>
          {p.note && <div className="mt-1 min-w-0 text-muted"><Markdown text={p.note} onOpenDoc={openDoc} /></div>}
        </Row>
      ))}

      {bySource.map((g) => (
        <div key={g.source}>
          {!card && <Label>{g.source}</Label>}
          {g.list.map((r) => (
            <Row key={r.path} on={cursor === r.path} result>
              <div className="flex items-center gap-2">
                <button onClick={() => toggle(r.path)} className="flex-1 min-w-0 flex items-center gap-1.5 text-left text-[13px] font-medium">
                  {open.has(r.path) ? <ChevronDown size={13} className="shrink-0" /> : <ChevronRight size={13} className="shrink-0" />}
                  <span className="truncate">{r.title}</span>
                </button>
                <span className="text-[10.5px] text-faint whitespace-nowrap">{[r.tasks.length && `${r.tasks.length} suggested`, r.kind, relDay(r.created.slice(0, 10))].filter(Boolean).join(' · ')}</span>
                <Button kind="ghost" onClick={() => openDoc(r.path)} title="Open the file">
                  <FileText size={12} />
                </Button>
                <Button onClick={() => clear(r, 'done')}>
                  <Check size={12} /> Done
                </Button>
                <Button kind="ghost" onClick={() => clear(r, 'dismissed')} title="Dismiss">
                  <X size={12} />
                </Button>
              </div>
              {r.source.startsWith('ai-center/') && <div className="pl-5"><RateBar kind="triage" refKey={r.path} /></div>}
              {open.has(r.path) && (
                <div className="pl-5 pt-1 text-[13px] select-text min-w-0">
                  <Markdown text={r.summary} onOpenDoc={openDoc} />
                  {r.files.map((f) => (
                    <div key={f} className="text-[11.5px] text-muted break-all">{f}</div>
                  ))}
                </div>
              )}
              {open.has(r.path) && r.tasks.map((t) => {
                const key = `${r.path} ${t}`
                const section = sectionOf(key)
                return (
                  <div key={key} className="flex flex-wrap items-center gap-2 pl-5 text-[12.5px]">
                    <span className="flex-1 min-w-48" dangerouslySetInnerHTML={{ __html: inlineMd(t) }} />
                    <SectionSelect sections={sections} value={section} onChange={(v) => setEdits({ ...edits, [key]: { section: v } })} />
                    <Button onClick={() => section && act(api.feedAddSuggested(r.path, t, section), `Added to ${section.join(' › ')}`)} disabled={!section}>
                      <Plus size={12} /> Task
                    </Button>
                  </div>
                )
              })}
            </Row>
          ))}
        </div>
      ))}

      {due.length > 0 && <Label>Overdue and due today</Label>}
      {due.map((t) => (
        <Row key={t.id} on={cursor === `due ${t.id}`}>
          <div className="flex items-center gap-2 text-[13px]">
            <Dot color={areaColor(s, t.category)} />
            <button onClick={() => go('tasks')} className="flex-1 min-w-0 truncate text-left" dangerouslySetInnerHTML={{ __html: inlineMd(t.title) }} />
            <span className={cx('text-[10.5px] whitespace-nowrap', isOverdue(t) ? 'text-danger' : 'text-faint')}>{`${relDay(dueDay(t))} ${endClock(t)}`.trim()}</span>
            <Button onClick={() => act(api.completeTask(t.id))}>
              <Check size={12} /> Done
            </Button>
          </div>
        </Row>
      ))}

      {fresh.length > 0 && <Label>New in your todo list</Label>}
      {fresh.map((t) => (
        <Row key={t.id} on={cursor === t.id}>
          <div className="flex items-center gap-2 text-[13px]">
            <Dot color={areaColor(s, t.category)} />
            <span className="flex-1 truncate" dangerouslySetInnerHTML={{ __html: inlineMd(t.title) }} />
            <span className="text-[10.5px] text-faint truncate">{t.due ? relDay(dueDay(t)) : t.section.at(-1)}</span>
            <Button kind="ghost" onClick={() => act(api.acknowledgeTasks([t.id]))}>
              Keep
            </Button>
          </div>
        </Row>
      ))}
    </section>
  )
}

const Label = ({ children }: { children: ReactNode }) => <div className="text-[11px] uppercase tracking-wide font-semibold text-faint mt-3 mb-1">{children}</div>

const Row = ({ on, children, result }: { on: boolean; children: ReactNode; result?: boolean }) => (
  <div ref={on ? (el) => void el?.scrollIntoView({ block: 'nearest' }) : undefined} className={cx('flex flex-col relative overflow-hidden gap-2 rounded-lg border border-line bg-raised px-3.5 py-3 my-2', on && 'ring-1 ring-accent', result && 'before:absolute before:inset-y-0 before:left-0 before:w-0.5 before:bg-[image:var(--gradient-accent)]')}>
    {children}
  </div>
)

function SectionSelect({ sections, value, onChange }: { sections: string[][]; value?: string[]; onChange: (v: string) => void }) {
  return (
    <select value={value?.join(' › ') ?? ''} onChange={(e) => onChange(e.target.value)} className="h-7 max-w-44 rounded-md border border-line bg-panel text-[12px] px-1" title="Heading in the todo list">
      {sections.map((x) => (
        <option key={x.join(' › ')}>{x.join(' › ')}</option>
      ))}
    </select>
  )
}
