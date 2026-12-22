import type { AppState } from '@shared/api'
import type { CalEvent } from '@shared/types'

/** Why the user can't edit this event in the app, or null if they can (mirrors Controller.editableEvent). */
export function eventLock(state: AppState, e: CalEvent): string | null {
  if (e.calendarBundleEvent) return 'Calendar bundle event: change it through a calendar proposal or in Google Calendar.'
  if (e.plannerBlockId) return 'Planner event: change it through its block.'
  if (state.vault.preferences.protectedCalendars.some((p) => e.calendarName.toLowerCase().startsWith(p.toLowerCase()))) return `${e.calendarName} is protected: the app never changes it.`
  if (state.calendar.calendars.find((c) => c.id === e.calendarId)?.writable === false) return `${e.calendarName} is read-only.`
  return null
}
