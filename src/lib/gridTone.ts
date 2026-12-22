/** How an item on the time grid is painted. Pure, so it can be tested. */
export type GridTone = 'event' | 'work' | 'proposal' | 'open'

export function gridTone(item: { id: string; calendarEvent?: boolean }): GridTone {
  // Something not saved yet, from the planner or the assistant.
  if (item.id.startsWith('ghost:')) return 'proposal'
  if (item.calendarEvent) return 'event'
  // Breaks and time kept free hold no work: they should look open.
  if (item.id.startsWith('break:') || item.id.startsWith('hold:')) return 'open'
  return 'work'
}
