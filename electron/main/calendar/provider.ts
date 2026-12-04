import type { EventRepeat } from '@shared/api'
import type { CalEvent, CalendarInfo } from '@shared/types'

/** A change the user made by hand in the app to one of their own events (one occurrence). */
export interface UserEventChange {
  title?: string
  start?: string
  end?: string
  description?: string
  /** `start` and `end` are dates (midnight, end exclusive) of an all-day event. */
  allDay?: boolean
}

export interface EventInput {
  title: string
  start: string
  end: string
  description?: string
  /** As in UserEventChange. */
  allDay?: boolean
  /** Only for userInsert: planner events never repeat. */
  repeat?: EventRepeat
}

/** A calendar backend: macOS Calendar (default) or Google Calendar directly. */
export interface CalendarProvider {
  readonly kind: 'macos' | 'google'
  readonly configured: boolean
  readonly connected: boolean
  connect(): Promise<void>
  disconnect(): void
  calendars(): Promise<CalendarInfo[]>
  events(calendars: CalendarInfo[], from: Date, to: Date): Promise<CalEvent[]>
  /** Creates a planner-tagged event; returns its id when known. */
  insert(calendarId: string, blockId: string, ev: EventInput): Promise<string | undefined>
  /** Only planner-tagged events may be patched or removed. */
  patch(calendarId: string, eventId: string, ev: EventInput, blockId?: string): Promise<void>
  remove(calendarId: string, eventId: string): Promise<void>
  /**
   * The only ways to create or change events the planner didn't create. Called solely from the user's own
   * action in the app (Controller.createEvent / editEvent / deleteEvent), never from Sync, planning or AI.
   */
  userInsert(calendarId: string, ev: EventInput): Promise<string | undefined>
  /** Returns the event's id afterwards (macOS ids include the occurrence start, so a move changes it). */
  userUpdate(calendarId: string, eventId: string, change: UserEventChange): Promise<string>
  userRemove(calendarId: string, eventId: string): Promise<void>
}
