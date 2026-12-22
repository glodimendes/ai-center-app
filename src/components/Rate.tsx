import { useState } from 'react'
import { AlertCircle, ThumbsDown, ThumbsUp } from 'lucide-react'
import type { RatingKind } from '@shared/ratings'
import { isoDate, isoWeek } from '@shared/time'
import { api } from '@/lib/api'
import { act, useStore } from '@/store/app'
import { cx } from '@/lib/util'
import { Button } from './ui'

const thisWeek = (s: NonNullable<ReturnType<typeof useStore.getState>['state']>) => s.vault.weeks[isoWeek(new Date())]

/** One tap: was this useful? An optional one-line reason follows the tap. Rating again replaces the earlier tap. */
export function RateBar({ kind, refKey }: { kind: RatingKind; refKey: string }) {
  const s = useStore((st) => st.state)!
  const mine = thisWeek(s)?.ratings?.find((r) => r.kind === kind && r.ref === refKey)
  const [asking, setAsking] = useState(false)
  const [note, setNote] = useState('')
  // The value just tapped: the note saves with it, not with whatever the pushed state shows by then.
  const [tapped, setTapped] = useState<boolean | null>(null)
  const tap = (useful: boolean) => (rate(useful), setTapped(useful), setAsking(true))
  const rate = (useful: boolean, text = '') => void act(api.addRating({ date: isoDate(new Date()), kind, useful, ref: refKey, note: text }))
  return (
    <span className="inline-flex items-center gap-1 text-[11.5px]">
      <span className="text-faint">Useful?</span>
      <Button kind="ghost" title="Useful" onClick={() => tap(true)} className={cx(mine?.useful === true && 'text-ok')}>
        <ThumbsUp size={12} />
      </Button>
      <Button kind="ghost" title="Not useful" onClick={() => tap(false)} className={cx(mine?.useful === false && 'text-danger')}>
        <ThumbsDown size={12} />
      </Button>
      {asking && (
        <input
          autoFocus
          value={note}
          placeholder="Why? (optional, Enter)"
          onChange={(e) => setNote(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setAsking(false)
            if (e.key === 'Enter') (rate(tapped ?? mine?.useful ?? true, note), setAsking(false), setNote(''))
          }}
          className="w-44 bg-transparent border-b border-line outline-none focus:border-accent"
        />
      )}
    </span>
  )
}

/** "Something was missed": a count for the week and a note on what it was. */
export function MissedButton() {
  const s = useStore((st) => st.state)!
  const missed = thisWeek(s)?.ratings?.filter((r) => r.missed) ?? []
  const count = missed.length
  const showMissed = useStore((st) => st.showMissed)
  const [asking, setAsking] = useState(false)
  const [note, setNote] = useState('')
  const save = () => (void act(api.addRating({ date: isoDate(new Date()), kind: 'missed', missed: true, note })), setAsking(false), setNote(''))
  return (
    <span className="inline-flex items-center gap-2">
      {asking && (
        <input
          autoFocus
          value={note}
          placeholder="What was missed? (Enter)"
          onChange={(e) => setNote(e.target.value)}
          onKeyDown={(e) => (e.key === 'Enter' ? save() : e.key === 'Escape' && setAsking(false))}
          className="w-52 bg-transparent border-b border-line outline-none focus:border-accent text-[12.5px]"
        />
      )}
      {!asking && count > 0 && (
        <button
          onClick={() => showMissed(isoWeek(new Date()), count - 1)}
          title="Show this item in Review"
          className="no-drag max-w-52 @max-3xl:max-w-32 truncate text-[12px] text-accent hover:underline"
        >
          Missed: {missed[count - 1].note || 'no note'}
        </button>
      )}
      <Button kind="ghost" onClick={() => (asking ? save() : setAsking(true))} title="Tell the baseline that something the assistant should have caught was missed">
        <AlertCircle size={13} /> Something was missed{count > 0 ? ` · ${count}` : ''}
      </Button>
    </span>
  )
}
