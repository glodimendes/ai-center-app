import { useState } from 'react'
import { notificationLabels, suggestedNotificationRules, type NotificationCategory, type NotificationRules } from '@shared/notifications'
import { Button } from '@/components/ui'
import { api } from '@/lib/api'
import { act } from '@/store/app'
import { input } from './AreaSettings'

export function NotificationSettings({ saved }: { saved?: NotificationRules }) {
  const [rules, setRules] = useState(saved ?? suggestedNotificationRules)
  const [cap, setCap] = useState(String(rules.cap))
  const limit = Number(cap)
  const valid = cap !== '' && Number.isInteger(limit) && limit > 0 && rules.quietStart !== '' && rules.quietEnd !== ''
  return (
    <div className="flex flex-col items-start gap-3 text-[13px]">
      {saved ? (
        <Button onClick={() => act(api.saveSettings({ notifications: { ...saved, paused: !saved.paused } }))}>
          {saved.paused ? 'Resume all notifications' : 'Pause all notifications'}
        </Button>
      ) : <p>Notifications are off until you enable them.</p>}
      {saved && <p className="text-[12px] text-muted">Pause and resume apply at once. The rules below apply after “Save notification rules”.</p>}
      <label className="flex items-center gap-2">
        Daily limit
        <input className={input} type="number" min="1" step="1" value={cap} onChange={(e) => setCap(e.target.value)} />
      </label>
      <label className="flex items-center gap-2">
        Quiet hours start
        <input className={input} type="time" value={rules.quietStart} onChange={(e) => setRules({ ...rules, quietStart: e.target.value })} />
      </label>
      <label className="flex items-center gap-2">
        Quiet hours end
        <input className={input} type="time" value={rules.quietEnd} onChange={(e) => setRules({ ...rules, quietEnd: e.target.value })} />
      </label>
      {(Object.keys(notificationLabels) as NotificationCategory[]).map((category) => (
        <label key={category} className="flex items-center gap-2">
          <input type="checkbox" checked={rules.categories[category]} onChange={(e) => setRules({ ...rules, categories: { ...rules.categories, [category]: e.target.checked } })} />
          {notificationLabels[category]}
        </label>
      ))}
      <Button kind="primary" disabled={!valid} onClick={() => act(api.saveSettings({ notifications: { ...rules, cap: limit, paused: saved?.paused ?? false } }))}>
        {saved ? 'Save notification rules' : 'Enable notifications'}
      </Button>
    </div>
  )
}
