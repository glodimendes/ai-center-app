import { currentZone, wallIn } from './zones'

export const notificationLabels = {
  deadlines: 'Deadlines',
  replies: 'Replies needing action',
  projects: 'Project updates'
}
export type NotificationCategory = keyof typeof notificationLabels

export interface NotificationRules {
  paused: boolean
  cap: number
  quietStart: string
  quietEnd: string
  categories: Record<NotificationCategory, boolean>
}

export const suggestedNotificationRules: NotificationRules = {
  paused: false,
  cap: 5,
  quietStart: '21:00',
  quietEnd: '08:00',
  categories: { deadlines: true, replies: true, projects: false }
}

export const notificationDay = (now: Date, zone = currentZone()) => wallIn(now, zone).slice(0, 10)

export function permitsNotification(rules: NotificationRules | undefined, category: NotificationCategory, shown: number, now: Date, zone = currentZone()) {
  if (!rules || rules.paused || rules.categories?.[category] !== true || !Number.isInteger(rules.cap) || shown >= rules.cap) return false
  const { quietStart: start, quietEnd: end } = rules
  const clock = /^([01]\d|2[0-3]):[0-5]\d$/
  if (!clock.test(start) || !clock.test(end)) return false
  const time = wallIn(now, zone).slice(11, 16)
  return !(start > end ? time >= start || time < end : time >= start && time < end)
}
