import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type MouseEventHandler, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { MoreHorizontal } from 'lucide-react'
import { cx } from '@/lib/util'
import { belongsTo, returnTarget, trapIndex } from '@/lib/focusTrap'

export function Button({
  children,
  onClick,
  kind = 'default',
  disabled,
  title,
  label,
  className
}: {
  children?: ReactNode
  /** Text after the icon; hidden when the view is narrow (it stays in the tooltip). */
  label?: string
  onClick?: MouseEventHandler<HTMLButtonElement>
  kind?: 'default' | 'primary' | 'ghost' | 'danger'
  disabled?: boolean
  title?: string
  className?: string
}) {
  return (
    <button
      // Not a submit button: in a form, Enter must reach Save, not the Cancel beside it.
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title ?? label}
      aria-label={label ?? title}
      data-kind={kind}
      className={cx(
        'inline-flex shrink-0 items-center gap-1.5 px-2.5 h-7 rounded-md whitespace-nowrap text-[12.5px] font-medium transition-colors disabled:opacity-40',
        kind === 'primary' && 'bg-accent-btn text-white shadow-accent hover:brightness-106',
        kind === 'default' && 'bg-panel shadow-xs hover:bg-hover in-[.toolbar]:bg-transparent in-[.toolbar]:shadow-none in-[.toolbar]:text-muted in-[.toolbar]:hover:bg-hover in-[.toolbar]:hover:text-ink',
        kind === 'ghost' && 'text-muted hover:text-ink hover:bg-hover',
        kind === 'danger' && 'text-danger hover:bg-danger-soft',
        className
      )}
    >
      {children}
      {label && <span className="@max-4xl:hidden">{label}</span>}
    </button>
  )
}

/** The window toolbar: one per view. Buttons in it are borderless grey (see Button). */
export function Header({ title, children, sub, nav }: { title: ReactNode; sub?: ReactNode; children?: ReactNode; /** Controls that belong to the title (date navigation): they follow it, and the title is never cut off. */ nav?: ReactNode }) {
  return (
    <header className="drag-region h-[52px] shrink-0 flex items-center gap-3 pl-[18px] pr-3.5 border-b border-line bg-window">
      <div className={cx('flex items-baseline gap-2', nav ? 'shrink-0' : 'min-w-0 flex-1')}>
        <h1 className="min-w-0 truncate text-[15px] font-bold leading-tight">{title}</h1>
        {sub && <div className={cx('min-w-0 shrink-[9999] truncate text-[12px] text-faint', nav ? '@max-5xl:hidden' : '@max-2xl:hidden')}>{sub}</div>}
      </div>
      {nav && (
        <>
          <div className="toolbar no-drag flex shrink-0 items-center gap-1">{nav}</div>
          <div className="flex-1" />
        </>
      )}
      <div className="toolbar no-drag flex shrink-0 items-center gap-2 @max-3xl:gap-1">{children}</div>
    </header>
  )
}

/** A segmented control for switching between views of the same thing. */
export function Segmented<T extends string>({ options, value, onChange, label, className }: {
  options: { key: T; label: ReactNode; title?: string }[]
  value: T
  onChange: (key: T) => void
  label: string
  className?: string
}) {
  return (
    <div role="group" aria-label={label} className={cx('inline-flex shrink-0 rounded-[7px] bg-sunken p-0.5', className)}>
      {options.map((o) => (
        <button key={o.key} type="button" aria-pressed={value === o.key} title={o.title} onClick={() => onChange(o.key)}
          className={cx('h-[22px] rounded-[5px] px-2.5 text-[12px] whitespace-nowrap text-ink', value === o.key ? 'bg-seg shadow-xs' : 'hover:bg-hover')}>
          {o.label}
        </button>
      ))}
    </div>
  )
}

/** A white inset group on the grey window; rows inside are split by hairlines (add `divide-y divide-line`). */
export const inset = 'rounded-lg bg-panel shadow-sm'

const escapeStack: { current: () => void }[] = []
let escapeListening = false

/** Esc closes only the most recently opened modal or popover, not every layer at once. */
export function useEscape(onEscape: () => void, active = true) {
  const ref = useRef(onEscape)
  ref.current = onEscape
  useEffect(() => {
    if (!active) return
    if (!escapeListening) {
      escapeListening = true
      window.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape' || !escapeStack.length) return
        e.preventDefault()
        escapeStack[escapeStack.length - 1].current()
      })
    }
    escapeStack.push(ref)
    return () => {
      const i = escapeStack.lastIndexOf(ref)
      if (i >= 0) escapeStack.splice(i, 1)
    }
  }, [active])
}

const FOCUSABLE = 'button:not(:disabled), input:not(:disabled), textarea:not(:disabled), select:not(:disabled), summary, a[href], [contenteditable="true"], [tabindex]:not([tabindex="-1"])'
const modalStack: HTMLElement[] = []
// The last thing focused outside any popover: where focus returns when a dialog was opened from a menu that is gone by then.
let lastOutside: HTMLElement | null = null
// Where focus last was in the dialog on top, to put it back if something moves it elsewhere.
let lastInside: HTMLElement | null = null
let focusListening = false
// A popover is portalled to the body; its anchor says which dialog it was opened from.
const popoverAnchors = new WeakMap<Element, Element>()
const inDialog = (el: Element, dialog: Element) => belongsTo<Element>(el, (node) => dialog.contains(node), (popover) => popoverAnchors.get(popover))

function listenForFocus() {
  if (focusListening) return
  focusListening = true
  window.addEventListener('focusin', (e) => {
    const t = e.target as HTMLElement
    if (!t.closest('[data-popover], [data-modal]')) lastOutside = t
    // Later: a popover or dialog that opens with an autofocused field is not registered yet.
    queueMicrotask(() => {
      const dialog = modalStack[modalStack.length - 1]
      const now = document.activeElement as HTMLElement | null
      if (!dialog || !now || now === document.body) return
      if (inDialog(now, dialog)) lastInside = now
      else (lastInside?.isConnected && inDialog(lastInside, dialog) ? lastInside : dialog).focus()
    })
  })
  window.addEventListener('keydown', (e) => {
    const dialog = modalStack[modalStack.length - 1]
    if (e.key !== 'Tab' || !dialog) return
    const active = document.activeElement as HTMLElement | null
    // A popover opened from the dialog is portalled outside it and holds its own focus.
    const scope = (active && inDialog(active, dialog) && active.closest<HTMLElement>('[data-popover]')) || dialog
    const items = Array.from(scope.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => el.getClientRects().length)
    const next = trapIndex(items.length, active ? items.indexOf(active) : -1, e.shiftKey)
    if (next === null) return
    e.preventDefault()
    ;(items[next] ?? dialog).focus()
  })
}
listenForFocus()

/** A modal dialog: named by `title`, holds focus while open, and gives it back to whatever opened it. */
export function Modal({ children, onClose, title, width = 'max-w-[560px]' }: { children: ReactNode; onClose: () => void; title: string; width?: string }) {
  useEscape(onClose)
  const ref = useRef<HTMLDivElement>(null)
  // Read while rendering: an autoFocus field inside has taken focus before any effect runs.
  const [opener] = useState(() => document.activeElement as HTMLElement | null)
  // A layout effect, so the dialog is on the stack before the focus check above runs.
  useLayoutEffect(() => {
    const dialog = ref.current!
    modalStack.push(dialog)
    // The dialog itself, not its first button, so that a stray Enter approves nothing.
    if (!dialog.contains(document.activeElement)) dialog.focus()
    return () => {
      modalStack.splice(modalStack.lastIndexOf(dialog), 1)
      const fallback = lastOutside
      // Later, so that a dialog that is still there (strict mode) or a new one keeps the focus.
      queueMicrotask(() => {
        if (dialog.isConnected || (document.activeElement && document.activeElement !== document.body)) return
        returnTarget([opener, fallback])?.focus()
      })
    }
  }, [opener])
  return (
    <div data-modal className="fixed inset-0 z-40 bg-black/25 dark:bg-black/55 flex items-start justify-center p-4 pt-[min(12vh,6rem)]" onMouseDown={onClose}>
      <div ref={ref} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1}
        className={cx('w-full max-h-full overflow-y-auto bg-raised rounded-xl shadow-pop surface-enter outline-none!', width)} onMouseDown={(e) => e.stopPropagation()}>
        {children}
      </div>
    </div>
  )
}

/**
 * Small popover anchored to its parent element, rendered in a portal so scrolling lists can't clip it.
 * It flips up or shifts sideways to stay inside the window.
 */
export function Popover({ children, onClose, className, align = 'left' }: { children: ReactNode; onClose: () => void; className?: string; align?: 'left' | 'right' }) {
  const anchor = useRef<HTMLSpanElement>(null)
  const ref = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<CSSProperties>({ top: 0, left: 0, visibility: 'hidden' })
  useLayoutEffect(() => {
    const place = () => {
      const host = anchor.current?.parentElement
      const el = ref.current
      if (!host || !el) return
      popoverAnchors.set(el, anchor.current!)
      const r = host.getBoundingClientRect()
      const m = 8
      const w = el.offsetWidth
      const left = Math.max(m, Math.min(align === 'right' ? r.right - w : r.left, window.innerWidth - w - m))
      const below = window.innerHeight - r.bottom - m - 4
      const above = r.top - m - 4
      const up = el.scrollHeight > below && above > below
      const maxHeight = Math.max(120, up ? above : below)
      setPos(up ? { left, bottom: window.innerHeight - r.top + 4, maxHeight } : { left, top: r.bottom + 4, maxHeight })
    }
    place()
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    return () => {
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
    }
  }, [align])
  useEffect(() => {
    // The trigger lives in the same wrapper; let its own click toggle instead of close-then-reopen.
    // Clicks inside another popover (one opened from this one) don't count as outside.
    const onDown = (e: MouseEvent) => {
      const t = e.target as Element
      if (ref.current?.contains(t) || anchor.current?.parentElement?.contains(t) || t.closest?.('[data-popover]')) return
      onClose()
    }
    setTimeout(() => window.addEventListener('mousedown', onDown))
    return () => window.removeEventListener('mousedown', onDown)
  }, [onClose])
  useEscape(onClose)
  return (
    <>
      <span ref={anchor} hidden />
      {createPortal(
        <div ref={ref} data-popover style={pos} className={cx('fixed z-50 overflow-y-auto bg-raised rounded-lg shadow-pop surface-enter p-2 max-w-[calc(100vw-16px)]', className)}>
          {children}
        </div>,
        document.body
      )}
    </>
  )
}

export function Dot({ color, className }: { color: string; className?: string }) {
  return <span className={cx('inline-block w-2 h-2 rounded-full shrink-0', className)} style={{ background: color }} />
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="text-muted text-[12.5px] py-10 text-center">{children}</div>
}

/** Crescent moon with "z"s, like Apple's sleep symbol: a postponed task. */
export function MoonZzz({ size = 12, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M11 4a7.5 7.5 0 1 0 9 9 6 6 0 0 1-9-9Z" />
      <path d="M15 2.5h4l-4 4h4" strokeWidth={1.7} />
    </svg>
  )
}

/** A "…" button with a short list of secondary actions, so a header keeps only what you use most. */
export function MoreMenu({ items }: { items: { label: string; icon?: ReactNode; onClick: () => void; hidden?: boolean }[] }) {
  const [open, setOpen] = useState(false)
  const shown = items.filter((i) => !i.hidden)
  if (!shown.length) return null
  return (
    <div className="relative">
      <Button kind="ghost" onClick={() => setOpen(!open)} title="More">
        <MoreHorizontal size={15} />
      </Button>
      {open && (
        <Popover onClose={() => setOpen(false)} align="right" className="w-52">
          {shown.map((i) => (
            <button
              key={i.label}
              onClick={() => {
                setOpen(false)
                i.onClick()
              }}
              className="w-full flex items-center gap-2.5 px-2.5 min-h-7 rounded-md text-[12.5px] text-left hover:bg-hover"
            >
              <span className="text-muted">{i.icon}</span>
              {i.label}
            </button>
          ))}
        </Popover>
      )}
    </div>
  )
}
