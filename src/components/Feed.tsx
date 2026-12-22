import { useState } from 'react'
import { parseTokens, taskInWords } from '@shared/tokens'
import { defaultSection, type Proposal, type ResultItem } from '@shared/feed'
import { reportChatDecision } from '@/lib/assistantChat'
import { api } from '@/lib/api'
import { Markdown, inline } from '@/lib/markdown'
import { act, useStore } from '@/store/app'
import { Button } from '@/components/ui'
import { HomeRow, reviewTime } from './HomeRow'
import { RateBar } from './Rate'

export function ProposedTask({ proposal, result }: { proposal: Proposal; result?: ResultItem }) {
  const [text, setText] = useState(proposal.text)
  const [heading, setHeading] = useState(proposal.heading)
  const [editing, setEditing] = useState(false)
  const sections = useStore((st) => st.state)!.vault.sections.map((x) => x.path)
  const openDoc = useStore((st) => st.openDoc)
  const section = defaultSection(sections, heading)
  const meta = [proposal.source, reviewTime(proposal.createdAt), proposal.source === 'Chat' && 'Nothing happens until you click'].filter(Boolean).join(' · ')
  const now = new Date()
  const { title } = parseTokens(text, now)
  // Everything after the title; empty for a plain line.
  const words = taskInWords(text, now)
  const trailing = words === text ? '' : words.slice(title.length).replace(/^ · /, '')
  return (
    <HomeRow kind="Task" title={inline(title || 'Proposed task', proposal.id)} meta={meta} trailing={trailing} initialOpen={proposal.source === 'Chat'}>
      {result ? (
        <>
          <button className="text-accent underline" onClick={() => openDoc(result.path)}>{result.title}</button>
          <ResultActions result={result} />
        </>
      ) : proposal.link && <p className="break-all text-muted">{proposal.link}</p>}
      {proposal.note && <Markdown text={proposal.note} onOpenDoc={openDoc} />}
      <form className="flex flex-wrap items-center gap-2" onSubmit={(event) => {
        event.preventDefault()
        if (section && text.trim()) void act(api.feedAccept(proposal.id, text, section).then(() => reportChatDecision(proposal.source, text, 'Added to Tasks by your click.')), `Added to ${section.join(' › ')}`)
      }}>
        {/* Read as words; the line as it will be saved, tokens and all, only on asking. */}
        {editing ? (
          <input autoFocus aria-label="Task text" className="flex-1 min-w-40 rounded border border-line bg-panel px-2 py-1" value={text} onChange={(e) => setText(e.target.value)} />
        ) : (
          <>
            <p className="flex-1 min-w-40 whitespace-pre-wrap break-words">{taskInWords(text, now)}</p>
            <Button kind="ghost" onClick={() => setEditing(true)}>Edit text</Button>
          </>
        )}
        <SectionSelect sections={sections} value={section} onChange={setHeading} />
        <button className="rounded-md bg-accent-btn px-2.5 py-1 text-white disabled:opacity-40" disabled={!section || !text.trim()}>Accept</button>
        <button type="button" data-review-dismiss className="rounded-md px-2.5 py-1 text-muted hover:bg-hover" onClick={() => void act(api.feedDismiss(proposal.id).then(() => reportChatDecision(proposal.source, proposal.text, 'Dismissed.')))}>Dismiss</button>
      </form>
    </HomeRow>
  )
}

export function ResultUpdate({ result, title }: { result: ResultItem; title?: string }) {
  return (
    <HomeRow title={result.title} meta={[title ?? result.source, result.kind, reviewTime(result.created)].filter(Boolean).join(' · ')} action="Show">
      <ResultActions result={result} />
    </HomeRow>
  )
}

function ResultActions({ result }: { result: ResultItem }) {
  const openDoc = useStore((st) => st.openDoc)
  return (
    <>
      <Markdown text={result.summary} onOpenDoc={openDoc} />
      {result.files.map((file) => <div key={file} className="break-all text-xs text-muted">{file}</div>)}
      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={() => openDoc(result.path)}>Open file</Button>
        <Button onClick={() => act(api.feedResult(result.path, 'done'))}>Done</Button>
        <Button kind="ghost" onClick={() => act(api.feedResult(result.path, 'dismissed'))}>Dismiss</Button>
        {result.source.startsWith('ai-center/') && <RateBar kind="triage" refKey={result.path} />}
      </div>
    </>
  )
}

export function ResultSuggestion({ result, text }: { result: ResultItem; text: string }) {
  const [heading, setHeading] = useState<string>()
  const sections = useStore((st) => st.state)!.vault.sections.map((x) => x.path)
  const openDoc = useStore((st) => st.openDoc)
  const section = defaultSection(sections, heading)
  return (
    <HomeRow kind="Task" title={inline(taskInWords(text, new Date()), text)} meta={`${result.source} · ${reviewTime(result.created)}`}>
      <button className="text-accent underline" onClick={() => openDoc(result.path)}>{result.title}</button>
      <div className="flex flex-wrap items-center gap-2">
        <SectionSelect sections={sections} value={section} onChange={setHeading} />
        <Button disabled={!section} onClick={() => section && act(api.feedAddSuggested(result.path, text, section), `Added to ${section.join(' › ')}`)}>Add task</Button>
      </div>
    </HomeRow>
  )
}

function SectionSelect({ sections, value, onChange }: { sections: string[][]; value?: string[]; onChange: (v: string) => void }) {
  return (
    <select value={value?.join(' › ') ?? ''} onChange={(e) => onChange(e.target.value)} className="h-7 max-w-44 rounded-md border border-line bg-panel px-1 text-xs" aria-label="Heading in the todo list">
      {sections.map((x) => <option key={x.join(' › ')}>{x.join(' › ')}</option>)}
    </select>
  )
}
