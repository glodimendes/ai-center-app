import { useState } from 'react'
import { api } from '@/lib/api'
import { act, useStore } from '@/store/app'
import { Button } from '@/components/ui'
import { input } from './AreaSettings'

/** Settings → Mail: which mailbox the mail-triage agent reads, and Gmail through Google's Gmail MCP server (read-only). */
export function MailSettings() {
  const s = useStore((st) => st.state)!
  const set = s.settings
  const [clientId, setClientId] = useState(set.gmailClientId ?? '')
  const [secret, setSecret] = useState(set.gmailClientSecret ?? '')
  const [query, setQuery] = useState(set.gmailQuery ?? '')
  const lastTriage = s.agents.find((run) => run.gmail)
  const save = () => act(api.saveSettings({ gmailClientId: clientId.trim(), gmailClientSecret: secret.trim(), gmailQuery: query.trim() }))
  return (
    <section className="rounded-xl border border-line bg-panel shadow-sm px-[18px] py-4 max-w-2xl">
      <h2 className="text-[14px] font-semibold">Mail</h2>
      <p className="text-[12.5px] text-muted mt-1">
        The mail-triage agent reads at most 10 unread mails, fetched by the app before the run (sender, subject, date and the first 2,000 characters). It cannot send, reply, label or delete: the app only calls three read tools of Google's Gmail MCP server, and the agent never sees that server.
      </p>
      <label className="flex flex-wrap items-center gap-2 mt-4 text-[12.5px]">
        <span className="text-muted">Mailbox</span>
        <select className={input} value={s.gmail.fixturesAvailable ? set.mailSource ?? 'fixtures' : 'gmail'} onChange={(e) => act(api.saveSettings({ mailSource: e.target.value as 'fixtures' | 'gmail' }))}>
          {s.gmail.fixturesAvailable && <option value="fixtures">Made-up test mailbox (dev only)</option>}
          <option value="gmail">Gmail (read-only)</option>
        </select>
      </label>
      <div className="mt-4 flex flex-col gap-2 text-[12.5px]">
        <span className="text-muted">Your own Google OAuth client (Personal mode, Desktop app, “Use this client for an AI-powered agent”). One sign-in requests Gmail read, Gmail compose, Calendar events, and Calendar List read permissions.</span>
        <input className={input} placeholder="Client ID" value={clientId} onChange={(e) => setClientId(e.target.value)} />
        <input className={input} placeholder="Client secret (if your client has one)" type="password" value={secret} onChange={(e) => setSecret(e.target.value)} />
        <input className={input} placeholder="Search (default: is:unread in:inbox)" value={query} onChange={(e) => setQuery(e.target.value)} />
        <div className="flex items-center gap-2">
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
      <p className="text-[12.5px] text-muted mt-4">
        Last Gmail triage {lastTriage ? `${new Date(lastTriage.startedAt).toLocaleString()} · ${lastTriage.status}` : 'has not run yet'}
      </p>
      {lastTriage?.note && <p role="status" className="text-[12.5px] mt-1">Mail skipped: {lastTriage.note}</p>}
      {lastTriage?.status === 'failed' && <p role="status" className="text-[12.5px] mt-1">{lastTriage.reason}</p>}
      <label className="flex items-center gap-2 mt-4 text-[12.5px] cursor-pointer">
        <input type="checkbox" checked={!!set.gmailTrainingOff} onChange={(e) => act(api.saveSettings({ gmailTrainingOff: e.target.checked }))} />
        <span>I have turned off model training for this Claude account.</span>
      </label>
    </section>
  )
}
