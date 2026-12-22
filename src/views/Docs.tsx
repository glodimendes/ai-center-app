import { useEffect, useRef, useState } from 'react'
import type { DocInfo } from '@shared/types'
import { ABOUT_ME_FILE, GOALS_FILE, PRIORITIES_FILE } from '@shared/paths'
import { api } from '@/lib/api'
import { useStore } from '@/store/app'
import { ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react'
import { cx } from '@/lib/util'
import { DocEditor } from '@/components/DocEditor'
import { Button, Empty, Header } from '@/components/ui'

const PINNED = [PRIORITIES_FILE, GOALS_FILE, ABOUT_ME_FILE]

export function Docs() {
  const { docPath, openDoc } = useStore()
  const [docs, setDocs] = useState<DocInfo[]>([])
  const [query, setQuery] = useState('')
  // Narrow windows show the list or the editor, never both. The editor stays mounted, so unsaved text survives Back.
  const [listOpen, setListOpen] = useState(!docPath)
  const list = useRef<HTMLElement>(null)
  const back = useRef<HTMLDivElement>(null)
  // Focus moves only after an explicit open or Back, whose control is now hidden; typing in Find keeps focus there.
  const focusNext = useRef<'list' | 'back' | null>(null)
  const open = (path: string) => {
    focusNext.current = 'back'
    setListOpen(false)
    openDoc(path)
  }
  useEffect(() => {
    const target = focusNext.current
    focusNext.current = null
    if (target === 'list') list.current?.querySelector<HTMLElement>('[aria-current]')?.focus()
    else if (target === 'back') back.current?.querySelector('button')?.focus()
  }, [listOpen])
  useEffect(() => {
    if (docPath) setListOpen(false)
  }, [docPath])

  useEffect(() => {
    void api.listDocs().then(setDocs)
  }, [])

  const groups = new Map<string, DocInfo[]>()
  for (const d of docs.filter((d) => !query || d.title.toLowerCase().includes(query.toLowerCase()) || d.path.toLowerCase().includes(query.toLowerCase())))
    groups.set(d.group, [...(groups.get(d.group) ?? []), d])
  const pinned = PINNED.map((p) => docs.find((d) => d.path === p)).filter((d): d is DocInfo => Boolean(d))

  return (
    <div className="on-window flex-1 min-h-0 flex flex-col">
      <Header title="Docs" sub={docs.find((d) => d.path === docPath)?.title}>
        <input
          value={query}
          onChange={(e) => (setQuery(e.target.value), setListOpen(true))}
          placeholder="Find a doc…"
          aria-label="Find a doc"
          className="w-56 @max-3xl:w-40 h-7 px-2.5 rounded-md bg-sunken text-[12.5px] outline-none placeholder:text-faint"
        />
      </Header>
      <div className="flex-1 min-h-0 flex">
        <aside ref={list} aria-label="Documents" className={cx('w-64 @max-4xl:w-56 shrink-0 border-r border-line bg-panel-side flex flex-col min-h-0 @max-3xl:w-full @max-3xl:border-r-0', !listOpen && '@max-3xl:hidden')}>
          <div className="flex-1 overflow-y-auto px-2 pt-1 pb-4">
            {!query && pinned.length > 0 && <Group title="Quick access" docs={pinned} active={docPath} onOpen={open} />}
            {[...groups].map(([g, list]) => (
              <Group key={g} title={g} docs={list} active={docPath} onOpen={open} collapsible forceOpen={Boolean(query)} />
            ))}
          </div>
        </aside>
        <div className={cx('flex-1 min-w-0 flex flex-col bg-panel', listOpen && '@max-3xl:hidden')}>
          <div ref={back} className="hidden @max-3xl:flex shrink-0 border-b border-line px-1.5 py-1">
            <Button kind="ghost" onClick={() => ((focusNext.current = 'list'), setListOpen(true))}>
              <ChevronLeft size={14} /> Back to documents
            </Button>
          </div>
          {docPath ? <DocEditor key={docPath} path={docPath} /> : <Empty>Pick a document to edit: your priorities, profile, projects or context.</Empty>}
        </div>
      </div>
    </div>
  )
}

function Group({ title, docs, active, onOpen, collapsible, forceOpen }: { title: string; docs: DocInfo[]; active: string | null; onOpen: (p: string) => void; collapsible?: boolean; forceOpen?: boolean }) {
  const hasActive = docs.some((d) => d.path === active)
  const [open, setOpen] = useState(false)
  const shown = !collapsible || open || hasActive || forceOpen
  return (
    <div className="mt-2">
      {collapsible ? (
        <button onClick={() => setOpen(!open)} aria-expanded={shown} className="w-full flex items-center gap-1 px-2 min-h-7 text-[12px] text-faint hover:text-ink">
          {shown ? <ChevronDown size={12} /> : <ChevronRight size={12} />} {title} <span className="ml-auto text-[11px]">{docs.length}</span>
        </button>
      ) : (
        <h3 className="px-2 text-[12px] text-faint mb-0.5">{title}</h3>
      )}
      {shown && docs.map((d) => (
        <button
          key={title + d.path}
          onClick={() => onOpen(d.path)}
          aria-current={active === d.path ? 'page' : undefined}
          className={cx('w-full text-left px-2.5 min-h-7 py-1 rounded-lg text-[12.5px] truncate', active === d.path ? 'bg-accent-soft text-accent font-medium' : 'hover:bg-hover')}
          title={d.path}
        >
          {d.title}
        </button>
      ))}
    </div>
  )
}
