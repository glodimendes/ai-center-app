/**
 * Where Tab goes inside a modal dialog: the index to focus, or null to let the browser take its normal
 * step. `current` is -1 when focus is on the dialog itself or has slipped outside it.
 */
export function trapIndex(count: number, current: number, back: boolean): number | null {
  if (!count) return -1
  if (current < 0) return back ? count - 1 : 0
  if (back) return current === 0 ? count - 1 : null
  return current === count - 1 ? 0 : null
}

/** What gets focus back when a dialog closes: the first candidate still on the page. */
export const returnTarget = <T extends { isConnected: boolean }>(candidates: (T | null | undefined)[]): T | undefined =>
  candidates.find((c): c is T => Boolean(c?.isConnected))

/** Whether focus on `el` belongs to `dialog`: inside it, or in a popover opened from it (portalled elsewhere, so followed through its anchor). */
export function belongsTo<T extends { closest(selector: string): T | null }>(el: T, inDialog: (node: T) => boolean, anchorOf: (popover: T) => T | undefined): boolean {
  for (let at: T | undefined = el; at; ) {
    if (inDialog(at)) return true
    const popover: T | null = at.closest('[data-popover]')
    at = popover ? anchorOf(popover) : undefined
  }
  return false
}
