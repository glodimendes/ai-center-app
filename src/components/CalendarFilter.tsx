import { useState, type ReactNode } from 'react'
import { Check, ChevronDown, ChevronRight, Lock, MoreVertical, Settings as Cog } from 'lucide-react'
import type { CalendarInfo } from '@shared/types'
import { api } from '@/lib/api'
import { act, useStore } from '@/store/app'
import { calendarColor, cx } from '@/lib/util'
import { useSaved } from '@/lib/useSaved'
import { useOpenSettings } from './SetupPanel'
import { Button, Popover } from './ui'

const SWATCHES = ['#d50000', '#e67c73', '#f4511e', '#f6bf26', '#33b679', '#0b8043', '#039be5', '#3f51b5', '#7986cb', '#8e24aa', '#616161']

/**
 * The calendar list, one group per account: the checkbox shows or hides a calendar, its menu picks
 * where new events go, whether its events block planning time, and its colour.
 */
export function CalendarList() {
  const state = useStore((s) => s.state)!
  const openSettings = useOpenSettings()
  const [folded, setFolded] = useSaved<string[]>('calendar-folded', [])
  const [connecting, setConnecting] = useState(false)
  const { calendars, connected, error } = state.calendar
  const hidden = new Set(state.settings.hiddenCalendars ?? [])
  const ignored = new Set(state.vault.preferences.ignoreCalendars)
  const isProtected = (name: string) => state.vault.preferences.protectedCalendars.some((p) => name.toLowerCase().startsWith(p.toLowerCase()))

  const groups = new Map<string, CalendarInfo[]>()
  for (const c of calendars) {
    const g = c.source || 'My calendars'
    groups.set(g, [...(groups.get(g) ?? []), c])
  }

  const setColor = (name: string, color: string | null) => {
    const next = { ...(state.settings.calendarColors ?? {}) }
    if (color) next[name] = color
    else delete next[name]
    void act(api.saveSettings({ calendarColors: next }))
  }
  const show = (names: string[]) => void act(api.saveSettings({ hiddenCalendars: calendars.map((c) => c.name).filter((n) => !names.includes(n)) }))
  const connect = async (provider: 'google' | 'macos') => {
    setConnecting(true)
    await act(api.saveSettings({ calendarProvider: provider }))
    // Google sign-in needs the user's own OAuth client first; its steps are on the settings page.
    if (provider === 'google' && !state.gmail?.configured) openSettings('calendar')
    else await act(api.connectCalendar())
    setConnecting(false)
  }

  if (!connected)
    return (
      <div className="px-3 py-2 flex flex-col items-start gap-2 text-[12px]">
        <span className="text-muted">Connect a calendar to see all of its calendars here.</span>
        <Button kind="primary" onClick={() => void connect('google')} disabled={connecting}>
          {connecting ? 'Waiting…' : 'Sign in with Google'}
        </Button>
        <Button onClick={() => void connect('macos')} disabled={connecting}>
          Use macOS Calendar
        </Button>
        <button onClick={() => openSettings('calendar')} className="text-accent">
          Calendar settings
        </button>
        {error && <span className="text-danger">{error}</span>}
      </div>
    )

  return (
    <div className="px-3 pb-4">
      {calendars.length === 0 && <div className="px-1 py-2 text-[12px] text-muted">No calendars found.</div>}
      {[...groups].map(([source, cals]) => {
        const closed = folded.includes(source)
        return (
          <div key={source} className="mb-1.5">
            <button onClick={() => setFolded(closed ? folded.filter((x) => x !== source) : [...folded, source])} className="w-full flex items-center gap-1 px-1 py-1 text-[12px] font-semibold text-muted hover:text-ink">
              <span className="flex-1 text-left truncate">{source}</span>
              {closed ? <ChevronRight size={13} /> : <ChevronDown size={13} />}
            </button>
            {!closed &&
              cals.map((c) => (
                <CalendarRow
                  key={c.id}
                  name={c.name}
                  color={calendarColor(state, c.name) ?? c.color}
                  visible={!hidden.has(c.name)}
                  busy={!ignored.has(c.name)}
                  locked={isProtected(c.name) ? 'Protected: the app never writes it' : !c.writable ? 'Read-only' : undefined}
                  isDefault={state.settings.defaultCalendar === c.name}
                  onColor={(x) => setColor(c.name, x)}
                  onOnly={() => show([c.name])}
                />
              ))}
          </div>
        )
      })}
      <div className="flex items-center gap-3 px-1 pt-1 text-[11.5px]">
        {hidden.size > 0 && (
          <button onClick={() => show(calendars.map((c) => c.name))} className="text-accent">
            Show all
          </button>
        )}
        <button onClick={() => openSettings('calendar')} className="flex items-center gap-1 text-faint hover:text-ink">
          <Cog size={11} /> Accounts
        </button>
      </div>
    </div>
  )
}

interface RowProps {
  name: string
  color: string
  visible: boolean
  busy: boolean
  /** Why nothing can be written to it. */
  locked?: string
  isDefault: boolean
  onColor: (c: string | null) => void
  onOnly: () => void
}

function CalendarRow({ name, color, visible, busy, locked, isDefault, onColor, onOnly }: RowProps) {
  const [open, setOpen] = useState(false)
  const done = (fn: () => void) => () => (setOpen(false), fn())
  return (
    <div className="relative flex items-center gap-2 px-1 py-1 rounded hover:bg-hover group">
      <button
        role="checkbox"
        aria-checked={visible}
        onClick={() => act(api.setCalendarVisible(name, !visible))}
        className="w-3.5 h-3.5 shrink-0 rounded-[4px] border-2 grid place-items-center text-white"
        style={{ borderColor: color, background: visible ? color : 'transparent' }}
        title={visible ? 'Hide' : 'Show'}
      >
        {visible && <Check size={10} strokeWidth={4} />}
      </button>
      <span onClick={() => act(api.setCalendarVisible(name, !visible))} className={cx('flex-1 min-w-0 truncate text-[12.5px] cursor-pointer', !visible && 'text-faint')} title={name}>
        {name}
      </span>
      {isDefault && <span className="shrink-0 text-[10px] text-accent" title="New events go here">default</span>}
      {!busy && <span className="shrink-0 text-[10px] text-faint" title="Free: time may be planned over its events">free</span>}
      {locked && (
        <span title={locked} className="shrink-0 text-faint">
          <Lock size={10} />
        </span>
      )}
      <button onClick={() => setOpen(!open)} className={cx('hit shrink-0 text-faint hover:text-ink', !open && 'opacity-0 group-hover:opacity-100 focus:opacity-100')} title="Options">
        <MoreVertical size={13} />
      </button>
      {open && (
        <Popover onClose={() => setOpen(false)} align="right" className="w-56">
          <Item onClick={done(onOnly)}>Show only this</Item>
          {!locked && <Item onClick={done(() => void act(api.saveSettings({ defaultCalendar: isDefault ? '' : name })))}>{isDefault ? 'Stop using for new events' : 'Use for new events'}</Item>}
          <Item onClick={done(() => void act(api.setCalendarBusy(name, !busy)))}>{busy ? 'Mark free (may plan over it)' : 'Mark busy (plan around it)'}</Item>
          <div className="grid grid-cols-6 gap-1.5 px-2 py-2 border-t border-line mt-1">
            {SWATCHES.map((x, i) => (
              <button key={x} onClick={done(() => onColor(x))} aria-label={`Colour ${i + 1}`} aria-pressed={x === color} className={cx('w-7 h-7 rounded-full', x === color && 'ring-2 ring-offset-1 ring-accent')} style={{ background: x }} />
            ))}
          </div>
          <Item onClick={done(() => onColor(null))}>The calendar's own colour</Item>
        </Popover>
      )}
    </div>
  )
}

function Item({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <button onClick={onClick} className="w-full px-2 py-1.5 rounded text-left text-[12.5px] hover:bg-hover">
      {children}
    </button>
  )
}
