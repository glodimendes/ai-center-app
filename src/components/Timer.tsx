import { useEffect, useState } from 'react'
import { Play, Square } from 'lucide-react'
import type { Timer } from '@shared/record'
import { BASELINE_LABELS } from '@shared/ratings'
import { fmtDuration, localISO } from '@shared/time'
import { api } from '@/lib/api'
import { act, useStore } from '@/store/app'
import { NewSlot, type SlotDraft } from './NewSlot'
import { Button } from './ui'

/** The current time, refreshed often enough for a minute counter. */
export function useNow(everyMs = 15_000) {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), everyMs)
    return () => clearInterval(id)
  }, [everyMs])
  return now
}

const toMinute = (d: Date) => localISO(new Date(Math.floor(d.getTime() / 60_000) * 60_000))

/** Start, or how long the running timer has been going and Stop (which asks what it was). */
export function TimerControl({ init }: { init?: Partial<Omit<Timer, 'startedAt'>> }) {
  const timer = useStore((s) => s.state!.timer)
  const now = useNow()
  const [stopping, setStopping] = useState<SlotDraft | null>(null)
  if (!timer)
    return (
      <span className="inline-flex items-center gap-1">
        <Button onClick={() => void act(api.timerStart(init))} title={init?.title ? `Time “${init.title}”` : 'Start timing; name it when you stop'}>
          <Play size={13} /> Start timer
        </Button>
        {!init?.title && BASELINE_LABELS.map((l) => (
          <Button key={l} kind="ghost" onClick={() => void act(api.timerStart({ title: l }))} title={`Time ${l}: counted in the Baseline card of the weekly review`}>
            {l}
          </Button>
        ))}
      </span>
    )
  const minutes = Math.max(0, Math.floor((now.getTime() - Date.parse(timer.startedAt)) / 60_000))
  return (
    <span className="inline-flex items-center gap-2 min-w-0">
      <span className="w-2 h-2 rounded-full bg-accent ring-2 ring-focus shrink-0" />
      <span className="truncate text-[12.5px]">
        <span className="font-medium tabular-nums">{fmtDuration(minutes)}</span>
        {timer.title && <span className="text-muted"> · {timer.title}</span>}
      </span>
      <Button kind="primary" onClick={() => setStopping({ start: toMinute(new Date(timer.startedAt)), end: toMinute(new Date()), timer })}>
        <Square size={12} /> Stop
      </Button>
      {stopping?.timer?.startedAt === timer.startedAt && <NewSlot draft={stopping} onClose={() => setStopping(null)} />}
    </span>
  )
}
