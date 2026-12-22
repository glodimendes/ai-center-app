import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import { AlignLeft, Clock3 } from 'lucide-react'

export const eventInput = 'min-w-0 max-w-full h-9 rounded-lg bg-sunken px-2.5 text-[13px] focus-visible:outline-2 focus-visible:outline-accent'
export const eventTitleInput = 'w-full min-w-0 border-b border-line px-0.5 pb-2 text-[24px] font-medium leading-tight outline-none focus:border-accent placeholder:text-muted'
export const eventSave = 'inline-flex h-9 items-center rounded-full bg-accent-btn px-5 text-[13px] font-medium text-white hover:brightness-106 disabled:opacity-40'

export function EventRow({ icon: Icon, children }: { icon: LucideIcon; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[18px_minmax(0,1fr)] items-start gap-3">
      <Icon size={17} className="mt-2.5 text-muted" aria-hidden="true" />
      <div className="min-w-0">{children}</div>
    </div>
  )
}

export function EventWhen({ children, options }: { children: ReactNode; options?: ReactNode }) {
  return (
    <EventRow icon={Clock3}>
      <div className="rounded-xl border border-line p-3">
        <div className="flex flex-wrap items-end gap-2">{children}</div>
        {options && <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-2">{options}</div>}
      </div>
    </EventRow>
  )
}

export function EventField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex min-w-0 flex-col gap-1">
      <span className="text-[11px] font-medium text-muted">{label}</span>
      {children}
    </label>
  )
}

export function EventDescription({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <EventRow icon={AlignLeft}>
      <EventField label="Description">
        <textarea value={value} onChange={(e) => onChange(e.target.value)} placeholder="Add a description" rows={3}
          className="w-full resize-y rounded-lg bg-sunken px-3 py-2 text-[13px] focus-visible:outline-2 focus-visible:outline-accent" />
      </EventField>
    </EventRow>
  )
}
