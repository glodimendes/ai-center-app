import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { Notification } from 'electron'
import { addDays, isoDate, parseDate } from '@shared/time'
import { notificationDay, permitsNotification, type NotificationCategory, type NotificationRules } from '@shared/notifications'

type Counts = Record<'shown' | 'opened' | 'dismissed' | 'acted', number>
type Totals = Record<string, Partial<Counts>>

const messages = {
  deadlines: ['Deadline approaching', 'An open task is due within 24 hours.'],
  replies: ['1 reply needs action', 'Mail triage just flagged a reply.'],
  projects: ['1 project update', 'Mail triage just flagged an update.']
}

export class ProactiveNotifications {
  private active = new Set<Notification>()
  private tracked = new Set<string>()

  constructor(private file: string, private rules: () => NotificationRules | undefined, private open: () => void) {}

  private save(totals: Totals) {
    writeFileSync(this.file + '.tmp', JSON.stringify(totals), { mode: 0o600 })
    renameSync(this.file + '.tmp', this.file)
  }

  private read(day: string): Totals {
    if (!existsSync(this.file)) return {}
    const totals = JSON.parse(readFileSync(this.file, 'utf8')) as Totals
    const cutoff = isoDate(addDays(parseDate(day), -89))
    const kept = Object.fromEntries(Object.entries(totals).filter(([date]) => date >= cutoff))
    if (Object.keys(kept).length !== Object.keys(totals).length) this.save(kept)
    return kept
  }

  private count(totals: Totals, day: string, event: keyof Counts) {
    const row = totals[day] ??= {}
    row[event] = (row[event] ?? 0) + 1
    this.save(totals)
  }

  private record(event: keyof Counts) {
    try {
      const day = notificationDay(new Date())
      this.count(this.read(day), day, event)
    } catch (err) {
      console.error('[notifications] recording count:', err)
    }
  }

  acted(key: string) {
    if (this.tracked.delete(key)) this.record('acted')
  }

  check(category: NotificationCategory, now: Date, key?: string) {
    try {
      const day = notificationDay(now)
      const totals = this.read(day)
      if (!key || !permitsNotification(this.rules(), category, totals[day]?.shown ?? 0, now) || !Notification.isSupported()) return false
      const [title, body] = messages[category]
      const notice = new Notification({ title, body })
      let opened = false
      notice.once('click', () => {
        opened = true
        this.active.delete(notice)
        this.record('opened')
        this.open()
      })
      notice.once('close', () => {
        this.active.delete(notice)
        if (!opened) this.record('dismissed')
      })
      notice.once('failed', () => this.active.delete(notice))
      this.count(totals, day, 'shown')
      this.active.add(notice)
      this.tracked.add(key)
      notice.show()
      return true
    } catch (err) {
      console.error('[notifications] checking rules:', err)
      return false
    }
  }
}
