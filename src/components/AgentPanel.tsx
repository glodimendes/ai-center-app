import { useState } from 'react'
import { Bot, Check, ChevronDown, ChevronRight, Play, Square, X } from 'lucide-react'
import type { AgentRun } from '@shared/agents'
import { parseTimes } from '@shared/schedule'
import { api } from '@/lib/api'
import { act, useStore } from '@/store/app'
import { cx } from '@/lib/util'
import { Button } from '@/components/ui'

const LABEL: Record<AgentRun['status'], string> = { starting: 'Starting', running: 'Running', done: 'Done', failed: 'Failed', cancelled: 'Cancelled' }

const clock = (iso?: string) => (iso ? new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '')

/** Preview: starts an agent run of a role on the test mailbox, and shows its status and every tool call (allowed or refused). */
export function AgentPanel() {
  const runs = useStore((st) => st.state)!.agents
  const signedIn = useStore((st) => st.state)!.agentsSignedIn
  const { schedule: sched, note } = useStore((st) => st.state)!.agentSchedule
  const [open, setOpen] = useState(false)
  const last = runs[0]
  const going = last?.status === 'starting' || last?.status === 'running'
  const allowed = last?.calls.filter((c) => c.allowed).length ?? 0
  const denied = (last?.calls.length ?? 0) - allowed

  return (
    <section className="rounded-2xl border border-line bg-panel p-5 min-w-0">
      <div className="flex items-center gap-2">
        <span className="grid place-items-center w-7 h-7 rounded-lg bg-accent-soft text-accent">
          <Bot size={14} />
        </span>
        <h2 className="text-[14px] font-semibold flex-1 min-w-0 truncate">Mail triage (test mailbox)</h2>
        <span className="text-[10.5px] text-faint">Preview</span>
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
            <Play size={12} /> Run
          </Button>
        )}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2 text-[12px]">
        <span className="text-muted">Runs at</span>
        <input
          key={sched.times.join(' ')}
          defaultValue={sched.times.join(', ')}
          placeholder="e.g. 08:00, 17:30"
          onBlur={(e) => void act(api.setAgentSchedule('mail-triage', { ...sched, times: parseTimes(e.target.value) }))}
          className="w-36 bg-transparent border-b border-line outline-none focus:border-accent"
        />
        <label className="inline-flex items-center gap-1.5 cursor-pointer">
          <input type="checkbox" checked={sched.paused} onChange={(e) => void act(api.setAgentSchedule('mail-triage', { ...sched, paused: e.target.checked }))} />
          <span>Pause</span>
        </label>
        <span className="text-faint">only while the app is open</span>
        {note && <span className={cx(/^(Missed|Not run)/.test(note) ? 'text-warn' : 'text-muted')}>{note}</span>}
      </div>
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
          {last.summary && <p className="mt-2">{last.summary}</p>}
          {last.calls.length > 0 && (
            <button className="mt-2 flex items-center gap-1 text-muted hover:text-ink" onClick={() => setOpen(!open)}>
              {open ? <ChevronDown size={13} /> : <ChevronRight size={13} />} Tool calls ({last.calls.length})
            </button>
          )}
          {open && (
            <ul className="mt-1 flex flex-col gap-0.5 font-mono text-[11.5px]">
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
        <p className="mt-3 text-[12.5px] text-muted">Reads a made-up mailbox through a read-only broker and posts what needs action to the feed below. Nothing is sent or changed.</p>
      )}
    </section>
  )
}
