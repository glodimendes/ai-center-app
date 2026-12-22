export const BUNDLE_TAG_PREFIX = 'bundle:'

export type CalendarChange =
  | { action: 'create'; calendarId: string; title: string; start: string; end: string }
  | { action: 'move'; calendarId: string; eventId: string; start: string; end: string }
  | { action: 'delete'; calendarId: string; eventId: string }

export interface BundleEvent {
  title: string
  start: string
  end: string
  etag: string
  allDay: boolean
}

export interface ReviewedChange {
  change: CalendarChange
  calendar: string
  before?: BundleEvent
}

export interface CalendarBundle {
  source?: 'Chat'
  createdAt?: string
  id: string
  changes: ReviewedChange[]
}

export interface BundleResult {
  applied: number
  error?: string
}
