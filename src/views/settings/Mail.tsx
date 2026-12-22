import { useState } from 'react'
import { isoDate } from '@shared/time'
import { weekdayWords } from '@shared/tokens'
import { api } from '@/lib/api'
import { act, useStore } from '@/store/app'
import { Button } from '@/components/ui'
import { input } from './AreaSettings'

/** Settings → Mail: which mailbox triage reads, and the Google sign-in that Gmail and Google Calendar share. */
export function MailSettings() {
  const s = useStore((st) => st.state)!
  const set = s.settings
  const [clientId, setClientId] = useState(set.gmailClientId ?? '')
  const [secret, setSecret] = useState(set.gmailClientSecret ?? '')
  const [query, setQuery] = useState(set.gmailQuery ?? '')
  const lastTriage = s.agents.find((run) => run.gmail)
  const save = () => act(api.saveSettings({ gmailClientId: clientId.trim(), gmailClientSecret: secret.trim(), gmailQuery: query.trim() }))
  return (
    <section className="rounded-lg bg-panel shadow-sm px-[18px] py-4 max-w-2xl">
      <h2 className="text-[14px] font-semibold">Mail</h2>
      <p className="text-[12.5px] text-muted mt-1">
        Mail triage only reads: the app fetches at most 10 unread mails before a run (sender, subject, date and the first 2,000 characters). Assistant chat reads mail the same way when your question needs it. The AI can draft a reply or propose a calendar change, but it cannot send or write. AI Center sends the reply, saves it as a Gmail draft or changes the calendar only after you click to approve that exact action. It never labels or deletes mail.
      </p>
      <h3 className="mt-4 text-[12px] font-semibold">Saved at once</h3>
      <label className="flex flex-wrap items-center gap-2 mt-2 text-[12.5px]">
        <span className="text-muted">Mailbox</span>
        <select className={input} value={s.gmail.fixturesAvailable ? set.mailSource ?? 'fixtures' : 'gmail'} onChange={(e) => act(api.saveSettings({ mailSource: e.target.value as 'fixtures' | 'gmail' }))}>
          {s.gmail.fixturesAvailable && <option value="fixtures">Made-up test mailbox (dev only)</option>}
          <option value="gmail">Gmail</option>
        </select>
      </label>
      <label className="flex items-center gap-2 mt-2 text-[12.5px] cursor-pointer">
        <input type="checkbox" checked={!!set.gmailTrainingOff} onChange={(e) => act(api.saveSettings({ gmailTrainingOff: e.target.checked }))} />
        <span>I have turned off model training for this Claude account.</span>
      </label>
      <h3 className="mt-5 text-[12px] font-semibold">Google sign-in and search: press Save</h3>
      <div className="mt-2 flex flex-col gap-2 text-[12.5px]">
        <span className="text-muted">Your own Google OAuth client (Personal mode, Desktop app, “Use this client for an AI-powered agent”). One sign-in requests Gmail read, Gmail compose, Calendar events, and Calendar List read permissions.</span>
        <input className={input} aria-label="Client ID" placeholder="Client ID" value={clientId} onChange={(e) => setClientId(e.target.value)} />
        <input className={input} aria-label="Client secret" placeholder="Client secret (if your client has one)" type="password" value={secret} onChange={(e) => setSecret(e.target.value)} />
        <input className={input} aria-label="Mail search" placeholder="Search (default: is:unread in:inbox)" value={query} onChange={(e) => setQuery(e.target.value)} />
        <div className="flex flex-wrap items-center gap-2">
          <Button onClick={() => void save()}>Save</Button>
          {s.gmail.connected ? (
            <>
              <span className="text-ok font-medium">{s.gmail.account ?? 'Connected. Reconnect to show the account.'}</span>
              <Button kind="danger" onClick={() => act(api.disconnectGmail(), 'Gmail disconnected')}>Disconnect Google</Button>
            </>
          ) : null}
          <Button kind="primary" disabled={!s.gmail.configured} onClick={() => act(api.connectGmail(), 'Gmail connected')}>
            {s.gmail.connected ? 'Reconnect Google' : 'Connect or reconnect Google'}
          </Button>
        </div>
      </div>
      {s.gmail.oldSignIn && (
        <div className="mt-4 flex flex-col items-start gap-2 text-[12.5px]">
          <span className="text-muted">
            An earlier version left a separate Google Calendar sign-in (a token file and client settings). This version does not use it.
            {s.gmail.connected ? ' Removing it is permanent: an earlier version would have to sign in again.' : ' You can remove it once Google is connected here.'}
          </span>
          <Button disabled={!s.gmail.connected} onClick={() => act(api.cleanupOldGoogle(), 'Old Google sign-in removed')}>Remove the old sign-in</Button>
        </div>
      )}
      <p className="text-[12.5px] text-muted mt-4">
        Last Gmail triage {lastTriage ? `${weekdayWords(isoDate(new Date(lastTriage.startedAt)), new Date())}, ${new Date(lastTriage.startedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} · ${lastTriage.status}` : 'has not run yet'}
      </p>
      {lastTriage?.note && <p role="status" className="text-[12.5px] mt-1">Mail skipped: {lastTriage.note}</p>}
      {lastTriage?.status === 'failed' && <p role="status" className="text-[12.5px] mt-1">{lastTriage.reason}</p>}
    </section>
  )
}
