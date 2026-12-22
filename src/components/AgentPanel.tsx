import { CalendarBundles } from './CalendarBundles'
import { useState } from 'react'
import { Bot, Check, ChevronDown, ChevronRight, Play, Square, X } from 'lucide-react'
import type { AgentRun } from '@shared/agents'
import { ASSISTANT_SLOTS } from '@shared/schedule'
import { api } from '@/lib/api'
import { act, useStore } from '@/store/app'
import { cx } from '@/lib/util'
import { Button } from '@/components/ui'
import { Markdown } from '@/lib/markdown'

import { MailDrafts } from './MailDrafts'

const LABEL: Record<AgentRun['status'], string> = { starting: 'Starting', running: 'Running', done: 'Done', failed: 'Failed', cancelled: 'Cancelled', skipped: 'Skipped' }

const clock = (iso?: string) => (iso ? new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '')

/** Preview: starts an agent run of a role on the test mailbox, and shows its status and every tool call (allowed or refused). */
export function AgentPanel() {
  const runs = useStore((st) => st.state)!.agents
  const signedIn = useStore((st) => st.state)!.agentsSignedIn
  const gmailAccount = useStore((st) => st.state)!.gmail.account
  const slots = useStore((st) => st.state)!.assistantRuns
  const [open, setOpen] = useState(false)
  const last = runs[0]
  const going = last?.status === 'starting' || last?.status === 'running'
  const allowed = last?.calls.filter((c) => c.allowed).length ?? 0
  const denied = (last?.calls.length ?? 0) - allowed

  return (
    <section className="rounded-xl border border-line bg-panel shadow-sm px-[18px] py-4 min-w-0">
      <div className="flex items-center gap-2">
        <span className="grid place-items-center w-7 h-7 rounded-lg bg-accent-soft text-accent">
          <Bot size={14} />
        </span>
        <h2 className="text-[14px] font-semibold flex-1 min-w-0 truncate">Daily assistant</h2>
        {going ? (
          <Button onClick={() => void act(api.cancelAgent(last.id))}>
            <Square size={12} /> Cancel
          </Button>
        ) : !signedIn ? (
          <Button kind="primary" onClick={() => void act(api.signInAgents())}>
            Sign in to Claude for agents
          </Button>
        ) : (
          <Button kind="primary" onClick={() => void act(api.runAgent('mail-triage'))}>
            <Play size={12} /> Run mail triage
          </Button>
        )}
      </div>
      <ul className="mt-3 divide-y divide-line text-[12px]">
        {ASSISTANT_SLOTS.map(({ id, label }) => {
          const slot = slots[id]
          const run = runs.find((item) => item.id === slot?.runId)
          const status = run?.status
          const tone = status === 'done' ? 'bg-ok-soft text-ok' : status === 'failed' ? 'bg-danger-soft text-danger' : 'bg-sunken text-muted'
          return (
            <li key={id} className="py-1.5">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span aria-hidden="true" className={cx('size-1.5 shrink-0 rounded-full', status === 'done' ? 'bg-ok' : status === 'failed' ? 'bg-danger' : status === 'running' || status === 'starting' ? 'bg-accent ring-2 ring-focus' : 'bg-line-strong')} />
                {slot && <span className="text-muted tabular-nums">{new Date(slot.at).toLocaleString([], { weekday: 'short', hour: '2-digit', minute: '2-digit' })}</span>}
                <span className="flex-1">{label}</span>
                <span className={cx('rounded-full px-2 py-0.5 text-[11px]', tone)}>{status ? LABEL[status] : slot ? slot.note ?? 'Run details expired' : 'No run yet'}</span>
              </div>
              {run?.reason && <p className="pl-3.5 text-danger">{run.reason}</p>}
              {run?.note && <p className="pl-3.5 text-muted">Mail skipped: {run.note}</p>}
            </li>
          )
        })}
      </ul>
      {runs.filter((run) => run.wrapUp).map((run) => (
        <div key={run.id} className="mt-3 border-t border-line pt-3 text-sm">
          <h3 className="font-semibold">Proposed evening wrap-up · {new Date(run.startedAt).toLocaleDateString()}</h3>
          <div className="my-2 min-w-0"><Markdown text={run.wrapUp?.text ?? ''} /></div>
          <Button onClick={() => void act(api.saveAssistantWrapUp(run.id))}>Save wrap-up</Button>
        </div>
      ))}
      {last ? (
        <div className="mt-3 text-[12.5px]">
          <div className="flex items-center gap-2 flex-wrap">
            <span className={cx('px-2 py-0.5 rounded-full text-[11.5px] font-medium border', last.status === 'done' && 'text-ok border-ok/40', last.status === 'failed' && 'text-danger border-danger/40', last.status !== 'done' && last.status !== 'failed' && 'text-muted border-line')}>{LABEL[last.status]}</span>
            <span className="text-muted">
              {clock(last.startedAt)}
              {last.endedAt ? ` to ${clock(last.endedAt)}` : ''} · {allowed} allowed, {denied} refused
            </span>
          </div>
          {last.reason && <p className="mt-2 text-danger">{last.reason}</p>}
          {last.note && <p className="mt-2">Mail skipped: {last.note}</p>}
          {last.summary && <div className="mt-2 min-w-0"><Markdown text={last.summary} /></div>}
          {last.calls.length > 0 && (
            <button className="mt-2 flex items-center gap-1 text-muted hover:text-ink" onClick={() => setOpen(!open)}>
              {open ? <ChevronDown size={13} /> : <ChevronRight size={13} />} Tool calls ({last.calls.length})
            </button>
          )}
          {open && (
            <ul className="mt-1 flex flex-col gap-0.5 rounded-md bg-sunken p-3 font-mono text-[11.5px]">
              {last.calls.map((c, i) => (
                <li key={i} className="flex items-start gap-1.5">
                  {c.allowed ? <Check size={12} className="mt-0.5 text-ok shrink-0" /> : <X size={12} className="mt-0.5 text-danger shrink-0" />}
                  <span className="text-faint">{clock(c.at)}</span>
                  <span>{c.tool}{c.detail ? ` ${c.detail}` : ''}</span>
                  {c.reason && <span className="text-danger font-sans">{c.reason}</span>}
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : (
        <p className="mt-3 text-[12.5px] text-muted">Set the daily slots in Settings → AI.</p>
      )}
      <CalendarBundles refresh={runs} />
      <MailDrafts refresh={runs} account={gmailAccount} />
    </section>
  )
}
