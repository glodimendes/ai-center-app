import { reportChatDecision } from '@/lib/assistantChat'
import { useEffect, useState } from 'react'
import type { MailAction, MailApproval, MailDraft, MailText } from '@shared/mail-drafts'
import { reviewTime } from './HomeRow'
import { Button, Modal } from './ui'

declare global {
  interface Window {
    mailDrafts: {
      list(): Promise<MailDraft[]>
      discard(id: string): Promise<void>
      review(request: { id: string; action: MailAction; text: MailText }): Promise<MailApproval>
      confirm(approval: MailApproval): Promise<void>
    }
  }
}

export function MailDrafts({ refresh, account, onCount, chatOnly }: { refresh: unknown; account?: string; onCount?: (count: number) => void; chatOnly?: boolean }) {
  const [drafts, setDrafts] = useState<MailDraft[]>([])
  const [editing, setEditing] = useState<MailDraft>()
  const [approval, setApproval] = useState<MailApproval>()
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const reload = () => window.mailDrafts.list().then(setDrafts).catch((error: Error) => setNotice(error.message))
  useEffect(() => {
    const refreshProposals = () => { void reload() }
    window.addEventListener('review-proposals-changed', refreshProposals)
    return () => window.removeEventListener('review-proposals-changed', refreshProposals)
  }, [])
  useEffect(() => { void reload() }, [refresh, account])

  const count = drafts.length
  useEffect(() => { onCount?.(count) }, [count, onCount])

  async function review(action: MailAction) {
    if (!editing || busy) return
    setBusy(true)
    setNotice('')
    try {
      setApproval(await window.mailDrafts.review({ id: editing.id, action, text: editing }))
    } catch (error) {
      setNotice((error as Error).message)
    } finally {
      setBusy(false)
    }
  }

  async function confirm(shown: MailApproval) {
    if (busy) return
    setBusy(true)
    try {
      await window.mailDrafts.confirm(shown)
      const outcome = shown.action === 'send' ? 'Email sent.' : 'Draft saved to Gmail.'
      setNotice(outcome)
      reportChatDecision(editing?.source, shown.subject, outcome)
    } catch (error) {
      setNotice((error as Error).message)
    } finally {
      setApproval(undefined)
      setEditing(undefined)
      setBusy(false)
      window.dispatchEvent(new Event('review-proposals-changed'))
    }
  }

  async function discard() {
    if (!editing || busy) return
    setBusy(true)
    try {
      await window.mailDrafts.discard(editing.id)
      setEditing(undefined)
      setNotice('Draft discarded.')
      reportChatDecision(editing.source, editing.subject, 'Draft discarded.')
      window.dispatchEvent(new Event('review-proposals-changed'))
    } catch (error) {
      setNotice((error as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return <>
    {drafts.filter((item) => !chatOnly || item.source === 'Chat').map((draft) => (
      <div key={draft.id} className="flex items-center gap-3 border-t border-line py-2.5">
        <span className="w-16 shrink-0 text-xs text-muted">Reply</span>
        <span className="flex-1 min-w-0 break-words">
          <span className="block font-medium">{draft.subject}</span>
          <span className="block text-xs text-muted">{draft.source ?? 'Mail triage'}{draft.createdAt && ` · ${reviewTime(draft.createdAt)}`}</span>
        </span>
        {chatOnly && <span className="text-xs text-muted">Nothing happens until you click</span>}
        <Button onClick={() => { setEditing(draft); setNotice('') }}>Review reply</Button>
      </div>
    ))}
    {!editing && notice && <p role="status" className="mt-2">{notice}</p>}
    {editing && <Modal title={approval ? 'Confirm Gmail action' : 'Edit reply'} onClose={() => { if (!busy) { setApproval(undefined); setEditing(undefined) } }}>
      <div className="space-y-3 p-6">
        <h3 className="font-semibold">{approval ? 'Confirm Gmail action' : 'Edit reply'}</h3>
        {approval && <p>From {approval.account}</p>}
        {(['to', 'subject', 'body'] as const).map((key) => <label key={key} className="block capitalize">
          {key}
          {approval ? <span className="block whitespace-pre-wrap break-words normal-case border-l-2 border-line pl-2 text-muted">{approval[key]}</span> :
            <textarea rows={key === 'body' ? 8 : 1} className="block w-full rounded border border-line bg-panel p-2 normal-case"
              value={editing[key]} onChange={(e) => setEditing({ ...editing, [key]: e.target.value })} />}
        </label>)}
        {notice && <p role="status">{notice}</p>}
        <div className="flex flex-wrap gap-2">
          {approval ? <>
            <Button disabled={busy} onClick={() => setApproval(undefined)}>Back to editing</Button>
            <Button disabled={busy} kind="primary" onClick={(e) => { if (e.nativeEvent.isTrusted) void confirm(approval) }}>
              {approval.action === 'send' ? 'Send email' : 'Save to Gmail drafts'}
            </Button>
          </> : <>
            <Button disabled={busy} onClick={() => void review('send')}>Review send</Button>
            <Button disabled={busy} onClick={() => void review('save')}>Review Gmail draft</Button>
            <Button disabled={busy} onClick={() => void discard()}>Discard</Button>
          </>}
        </div>
      </div>
    </Modal>}
  </>
}
