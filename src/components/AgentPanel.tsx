import { Bot, Check, Play, Square, X } from 'lucide-react'
import type { AgentRun } from '@shared/agents'
import { ASSISTANT_SLOTS, assistantSettings, hhmm } from '@shared/schedule'
import { api } from '@/lib/api'
import { act, useStore } from '@/store/app'
import { cx } from '@/lib/util'
import { Button } from '@/components/ui'
import { isoDate } from '@shared/time'
import { Markdown } from '@/lib/markdown'

const LABEL: Record<AgentRun['status'], string> = { starting: 'Starting', running: 'Running', done: 'Done', failed: 'Failed', cancelled: 'Cancelled', skipped: 'Skipped' }

const clock = (iso?: string) => (iso ? new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '')

/** Slot status, run controls and recent run details. */
export function AgentPanel({ now, expanded, onToggle }: { now: Date; expanded: boolean; onToggle: (open: boolean) => void }) {
  const runs = useStore((st) => st.state)!.agents
  const signedIn = useStore((st) => st.state)!.agentsSignedIn
  const schedule = assistantSettings(useStore((st) => st.state)!.settings.assistantSchedule)
  const slots = useStore((st) => st.state)!.assistantRuns
  const last = runs[0]
  const going = last?.status === 'starting' || last?.status === 'running'

  const today = isoDate(now)
  const todaySlots = ASSISTANT_SLOTS.flatMap(({ id, label }) => {
    const slot = slots[id]
    return slot && isoDate(new Date(slot.at)) === today ? [{ ...slot, label }] : []
  }).sort((a, b) => b.at - a.at)
  const latest = todaySlots[0]
  const latestRun = runs.find((run) => run.id === latest?.runId)
  const next = Object.values(schedule.slots).filter((slot) => slot.enabled).map((slot) => slot.time).sort()
    .find((time) => time > hhmm(now))
  const statusLine = going ? 'Assistant running' : schedule.paused ? 'Assistant paused'
    : latest && latestRun?.note ? `${hhmm(new Date(latest.at))} ran without mail · Retry`
    : latestRun?.status === 'failed' ? `${latest.label} failed · Details`
    : next ? `Next run ${next}` : latest ? `${todaySlots.length} slot${todaySlots.length === 1 ? '' : 's'} today` : 'Assistant runs'

  return (
    <details open={expanded} onToggle={(event) => onToggle(event.currentTarget.open)} className={cx('text-xs text-muted', expanded && 'basis-full')}>
      <summary className="flex list-none cursor-pointer items-center gap-1.5">
        {ASSISTANT_SLOTS.map(({ id, label }) => {
          const slot = slots[id]
          const run = runs.find((item) => item.id === slot?.runId && isoDate(new Date(slot.at)) === today)
          return <span key={id} title={`${label} · ${run ? LABEL[run.status] : 'No run today'}`} className={cx('size-1.5 rounded-full', run?.status === 'done' ? 'bg-ok' : run?.status === 'failed' ? 'bg-danger' : 'bg-line-strong')} />
        })}
        <span>{statusLine}</span>
      </summary>
      <div className="mt-2 rounded-lg border border-line bg-raised p-3">
        <div className="flex flex-wrap items-center gap-2">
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
              <Play size={12} /> {latestRun?.note ? 'Retry mail triage only' : 'Run mail triage only'}
            </Button>
          )}
        </div>
        <Button kind="ghost" onClick={() => void act(api.saveSettings({ assistantSchedule: { ...schedule, paused: !schedule.paused } }))}>
          {schedule.paused ? 'Resume runs' : 'Pause runs'}
        </Button>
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
                {run?.note && <p className="pl-3.5 text-muted">{run.gmail ? 'Mail skipped: ' : ''}{run.note}</p>}
              </li>
            )
          })}
        </ul>
        {runs.map((run) => (
          <details key={run.id} className="mt-3 text-[12.5px]">
            <summary className="cursor-pointer">{new Date(run.startedAt).toLocaleDateString()} · {clock(run.startedAt)} · {LABEL[run.status]}</summary>
            {run.endedAt && <p className="mt-2">Ended {clock(run.endedAt)}</p>}
            {run.reason && <p className="mt-2 text-danger">{run.reason}</p>}
            {run.note && <p className="mt-2">{run.gmail ? 'Mail skipped: ' : ''}{run.note}</p>}
            {run.summary && <div className="mt-2 min-w-0"><Markdown text={run.summary} /></div>}
            {run.calls.length > 0 && <details className="mt-2">
              <summary className="cursor-pointer">Tool calls ({run.calls.filter((call) => call.allowed).length} allowed, {run.calls.filter((call) => !call.allowed).length} refused)</summary>
              <ul className="mt-1 flex flex-col gap-0.5 rounded-md bg-sunken p-3 font-mono text-[11.5px]">
                {run.calls.map((c, i) => (
                  <li key={i} className="flex items-start gap-1.5">
                    {c.allowed ? <Check size={12} className="mt-0.5 text-ok shrink-0" /> : <X size={12} className="mt-0.5 text-danger shrink-0" />}
                    <span className="text-faint">{clock(c.at)}</span>
                    <span>{c.tool}{c.detail ? ` ${c.detail}` : ''}</span>
                    {c.reason && <span className="text-danger font-sans">{c.reason}</span>}
                  </li>
                ))}
              </ul>
            </details>}
          </details>
        ))}
        {!runs.length && (
          <p className="mt-3 text-[12.5px] text-muted">Set the daily slots in Settings → AI.</p>
        )}
      </div>
    </details>
  )
}
