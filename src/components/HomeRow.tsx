import type { ReactNode } from 'react'

export function HomeRow({ kind, title, meta, trailing, action = 'Review', initialOpen, children }: {
  kind?: string
  title: ReactNode
  meta?: ReactNode
  /** Short metadata at the row end. */
  trailing?: ReactNode
  action?: string
  initialOpen?: boolean
  children: ReactNode
}) {
  return (
    <details data-review-row open={initialOpen} className="border-t border-line">
      <summary className="flex cursor-pointer list-none items-center gap-3 py-2.5">
        {kind && <span className="w-16 shrink-0 text-xs text-muted">{kind}</span>}
        <span className="flex-1 min-w-0 break-words">
          <span className="block font-medium">{title}</span>
          {meta && <span className="block text-xs text-muted">{meta}</span>}
        </span>
        {/* Shrinks and wraps so long metadata never squeezes the title out in a narrow pane. */}
        {trailing && <span className="min-w-0 max-w-[40%] text-right text-xs text-muted break-words">{trailing}</span>}
        <span className="shrink-0 rounded-md border border-line px-2 py-1 text-xs text-accent">{action}</span>
      </summary>
      <div className="pb-3 space-y-2">{children}</div>
    </details>
  )
}

export const reviewTime = (at: string) => new Date(at).toLocaleString([], {
  month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'
})
