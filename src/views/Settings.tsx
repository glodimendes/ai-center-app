import { Bell } from 'lucide-react'
import { NotificationSettings } from './settings/Notifications'
import { ASSISTANT_SLOTS, assistantSettings } from '@shared/schedule'
import { useEffect, useState, type ReactNode } from 'react'
import { Mail, CalendarDays, Clock, Cpu, Plug, ExternalLink, FolderOpen, LayoutGrid, Settings as SettingsIcon } from 'lucide-react'
import { cx } from '@/lib/util'
import type { Preferences, Weekday } from '@shared/types'
import { PREFERENCES_FILE, TODOS_FILE } from '@shared/paths'
import { api } from '@/lib/api'
import { act, useStore } from '@/store/app'
import { Button, Header } from '@/components/ui'
import { HeadingMap } from './settings/HeadingMap'
import { AreaSettings, DurationInput, input } from './settings/AreaSettings'
import { StrategySettings } from './settings/StrategySettings'
import { DayRules } from './settings/DayRules'
import { MailSettings } from './settings/Mail'
import { ConnectSettings } from './settings/Connect'
import { SetupStatus } from '@/components/SetupPanel'
import { TimeZoneSettings } from './settings/TimeZone'
import { CleanupDialog } from '@/components/CleanupDialog'
import { retentionOf, type Retention } from '@shared/cleanup'

const PAGES = [
  { key: 'general', label: 'General', icon: SettingsIcon },
  { key: 'calendar', label: 'Calendar', icon: CalendarDays },
  { key: 'connect', label: 'Connect AI tools', icon: Plug },
  { key: 'ai', label: 'AI in the app', icon: Cpu },
  { key: 'mail', label: 'Mail', icon: Mail },
  { key: 'areas', label: 'Areas', icon: LayoutGrid },
  { key: 'notifications', label: 'Notifications', icon: Bell },
  { key: 'schedule', label: 'Schedule', icon: Clock }
] as const
type PageKey = (typeof PAGES)[number]['key']

const DAYS: Weekday[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']

export function Settings() {
  const s = useStore((st) => st.state)!
  const assistant = assistantSettings(s.settings.assistantSchedule)
  const [prefs, setPrefs] = useState<Preferences>(s.vault.preferences)
  const [clientId, setClientId] = useState(s.settings.googleClientId ?? '')
  const [secret, setSecret] = useState(s.settings.googleClientSecret ?? '')
  const [connecting, setConnecting] = useState(false)
  const [cleaning, setCleaning] = useState(false)
  const [page, setPageState] = useState<PageKey>(() => {
    try {
      const k = localStorage.getItem('settings-page')
      return PAGES.some((p) => p.key === k) ? (k as PageKey) : 'general'
    } catch {
      return 'general'
    }
  })
  const setPage = (k: PageKey) => {
    setPageState(k)
    try {
      localStorage.setItem('settings-page', k)
    } catch {
      /* per-device convenience only */
    }
  }
  const dirty = JSON.stringify(prefs) !== JSON.stringify(s.vault.preferences)

  useEffect(() => {
    if (!dirty) setPrefs(s.vault.preferences)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.vault.preferences])

  const calendars = s.calendar.calendars

  const connect = async () => {
    setConnecting(true)
    if (s.calendar.provider === 'google') await act(api.saveSettings({ googleClientId: clientId.trim(), googleClientSecret: secret.trim() }))
    await act(api.connectCalendar(), 'Calendar connected')
    setConnecting(false)
  }

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      <Header title="Settings">
        {(dirty || !s.vault.preferencesFileExists) && (
          <Button kind="primary" onClick={() => act(api.savePreferences(prefs), 'Preferences saved to the vault')}>
            {s.vault.preferencesFileExists ? 'Save preferences' : 'Create preferences file'}
          </Button>
        )}
      </Header>
      <div className="flex-1 min-h-0 flex @max-3xl:flex-col">
        <nav className="w-52 shrink-0 border-r border-line/50 p-3 flex flex-col gap-0.5 @max-3xl:w-auto @max-3xl:flex-row @max-3xl:overflow-x-auto @max-3xl:border-r-0 @max-3xl:border-b @max-3xl:py-2">
          {PAGES.map((p) => (
            <button
              key={p.key}
              onClick={() => setPage(p.key)}
              className={cx('flex items-center gap-2.5 px-2.5 h-8 rounded-lg text-[13px] text-left whitespace-nowrap', page === p.key ? 'bg-accent-soft text-accent font-medium' : 'text-muted hover:bg-sunken hover:text-ink')}
            >
              <p.icon size={14} /> {p.label}
            </button>
          ))}
        </nav>
        <div className="flex-1 min-w-0 overflow-y-auto">
        <div className="max-w-3xl mx-auto px-6 @max-3xl:px-4 py-8 flex flex-col gap-10">
          {page === 'notifications' && (
            <Card title="Proactive notifications" desc="AI Center shows short labels and reasons on this Mac.">
              <NotificationSettings saved={s.settings.notifications} />
            </Card>
          )}
          {page === 'general' && (
            <>
            <Card title="Vault" desc="Where tasks, docs and logs are read from and written to.">
              <div className="flex items-center gap-2">
                <code className="flex-1 text-[12px] bg-sunken px-2 py-1.5 rounded-md truncate">{s.vault.vaultPath}</code>
                <Button
                  onClick={async () => {
                    const p = await api.chooseVault()
                    if (p) await act(api.saveSettings({ vaultPath: p }), 'Vault changed')
                  }}
                >
                  <FolderOpen size={13} /> Change
                </Button>
                <Button kind="ghost" onClick={() => api.revealVault()}>
                  Open
                </Button>
              </div>
              <label className="flex items-center gap-2 mt-3 text-[12.5px]">
                <input type="checkbox" checked={s.settings.autoCommit} onChange={(e) => act(api.saveSettings({ autoCommit: e.target.checked }))} />
                Commit each change to the vault's git history (authored by you) so everything can be undone
              </label>
            </Card>
            <Card title="Clean up" desc="How long the app keeps what it wrote itself. Nothing is deleted without a preview and your click, and Undo brings it back. Your own notes and tasks are never touched.">
              <div className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-2 items-center text-[12.5px] max-w-md">
                {(
                  [
                    ['briefs', 'Daily briefs (days)'],
                    ['results', 'Results you have dealt with (days)'],
                    ['data', "The app's usage log (days)"]
                  ] as [keyof Retention, string][]
                ).map(([k, label]) => (
                  <label key={k} className="contents">
                    {label}
                    <input
                      type="number"
                      min={7}
                      className={cx(input, 'w-20')}
                      defaultValue={retentionOf(s.settings.retention)[k]}
                      onBlur={(e) => act(api.saveSettings({ retention: { ...retentionOf(s.settings.retention), [k]: Number(e.target.value) } }))}
                    />
                  </label>
                ))}
              </div>
              <Button className="mt-3" onClick={() => setCleaning(true)}>
                Clean up now…
              </Button>
              {cleaning && <CleanupDialog onClose={() => setCleaning(false)} />}
            </Card>
            <Card title="Time zone" desc="Times are stored in UTC and shown in this computer's zone (coming days in a planned trip's), daylight saving included. Change zone in macOS; past work, pins and calendar events keep the real moment, while working hours and day rules follow the local clock.">
              <TimeZoneSettings />
            </Card>
            <Card title="Vault setup" desc="The framework AI Center works on: the entry point AI tools read first, the rules they follow, and your context and task files. Checked at every start, so after every update. Missing files can be added; existing files are never changed.">
              <SetupStatus />
              <div className="flex gap-2 mt-3">
                <Button kind="ghost" onClick={() => act(api.checkSetup(), 'Setup checked')}>
                  Check now
                </Button>
                {(s.settings.checklistDismissed || s.settings.setupCheckDismissed) && (
                  <Button kind="ghost" onClick={() => act(api.saveSettings({ checklistDismissed: false, setupCheckDismissed: '' }))}>
                    Show the Home checklist again
                  </Button>
                )}
              </div>
            </Card>
            </>
          )}
          {page === 'connect' && <ConnectSettings />}
          {page === 'calendar' && (
            <>
            <Card title="Calendar" desc="Reads all your calendars to find free time and writes approved blocks into each area's calendar. Only events the planner created are ever changed, and edits you make in your calendar win.">
              <div className="flex rounded-md border border-line overflow-hidden w-fit mb-4">
                {(
                  [
                    ['macos', 'macOS Calendar (recommended)'],
                    ['google', 'Google Calendar (direct)']
                  ] as const
                ).map(([k, label]) => (
                  <button
                    key={k}
                    onClick={() => act(api.saveSettings({ calendarProvider: k }))}
                    className={`px-3 h-7 text-[12px] ${s.calendar.provider === k ? 'bg-accent text-white' : 'text-muted hover:bg-sunken'}`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {s.calendar.connected ? (
                <div className="flex items-center gap-3">
                  <span className="text-ok text-[12.5px] font-medium">Connected</span>
                  <span className="text-[12px] text-muted">
                    {calendars.length} calendars{s.calendar.lastRefresh && ` · refreshed ${new Date(s.calendar.lastRefresh).toLocaleTimeString()}`}
                  </span>
                  <span className="flex-1" />
                  <Button onClick={() => act(api.refreshCalendar())}>Refresh</Button>
                  <Button kind="danger" onClick={() => act(api.disconnectCalendar(), 'Disconnected')}>
                    Disconnect
                  </Button>
                </div>
              ) : s.calendar.provider === 'macos' ? (
                <>
                  <ol className="text-[12.5px] text-muted list-decimal pl-5 space-y-1 mb-4">
                    <li>
                      Make sure your Google account is in macOS: <b>System Settings → Internet Accounts → Google</b>, with <b>Calendars</b> switched on. (If the
                      Calendar app already shows your Google calendars, you're set.)
                    </li>
                    <li>Click <b>Allow calendar access</b> and confirm the macOS prompt. No Google Cloud project, no cost, no weekly re-login.</li>
                  </ol>
                  <div className="flex items-center gap-3">
                    <Button kind="primary" onClick={connect} disabled={connecting}>
                      {connecting ? 'Waiting for macOS…' : 'Allow calendar access'}
                    </Button>
                    {s.calendar.error && <span className="text-danger text-[12px]">{s.calendar.error}</span>}
                  </div>
                </>
              ) : (
                <>
                  <p className="text-[12px] text-muted mb-2">Free (no billing). In “Testing” mode Google signs you out every 7 days; set the project to “In production” to avoid that.</p>
                  <ol className="text-[12.5px] text-muted list-decimal pl-5 space-y-1 mb-4">
                    <li>
                      Open{' '}
                      <a className="text-accent underline" href="https://console.cloud.google.com/projectcreate" target="_blank" rel="noreferrer">
                        Google Cloud Console <ExternalLink size={10} className="inline" />
                      </a>{' '}
                      and create a project (e.g. "AI Center").
                    </li>
                    <li>
                      Enable the{' '}
                      <a className="text-accent underline" href="https://console.cloud.google.com/apis/library/calendar-json.googleapis.com" target="_blank" rel="noreferrer">
                        Google Calendar API
                      </a>
                      .
                    </li>
                    <li>
                      Under <b>Google Auth Platform → Branding/Audience</b>, set up the consent screen as <b>External</b>, keep it in <b>Testing</b>, and add your own Gmail
                      address as a test user.
                    </li>
                    <li>
                      Under <b>Clients</b>, create an OAuth client of type <b>Desktop app</b>. Copy its client ID and secret here.
                    </li>
                    <li>Click Connect: your browser opens Google's sign-in, then you come back here.</li>
                  </ol>
                  <div className="grid grid-cols-[110px_1fr] gap-2 items-center text-[12.5px]">
                    <span className="text-muted">Client ID</span>
                    <input className={input} value={clientId} onChange={(e) => setClientId(e.target.value)} placeholder="…apps.googleusercontent.com" />
                    <span className="text-muted">Client secret</span>
                    <input className={input} value={secret} onChange={(e) => setSecret(e.target.value)} type="password" />
                  </div>
                  <div className="mt-3 flex items-center gap-3">
                    <Button kind="primary" onClick={connect} disabled={!clientId || !secret || connecting}>
                      {connecting ? 'Waiting for browser…' : 'Connect'}
                    </Button>
                    {s.calendar.error && <span className="text-danger text-[12px]">{s.calendar.error}</span>}
                  </div>
                </>
              )}
            </Card>
            </>
          )}
          {page === 'ai' && (
            <>
            <Card title="Daily assistant" desc="Runs while the app is open, using the agents’ own sign-in. Missed slots are skipped.">
              <label className="flex items-center gap-2 mb-3">
                <input type="checkbox" checked={assistant.paused} onChange={(event) => void act(api.saveSettings({ assistantSchedule: { ...assistant, paused: event.target.checked } }))} />
                Pause daily assistant
              </label>
              {ASSISTANT_SLOTS.map(({ id, label }) => {
                const slot = assistant.slots[id]
                const save = (patch: Partial<typeof slot>) => void act(api.saveSettings({ assistantSchedule: { ...assistant, slots: { ...assistant.slots, [id]: { ...slot, ...patch } } } }))
                return <div key={id} className="flex flex-wrap items-center gap-3 mb-2">
                  <label className="flex items-center gap-2">
                    <input type="checkbox" checked={slot.enabled} onChange={(event) => save({ enabled: event.target.checked })} />
                    {label}
                  </label>
                  <input className={input} type="time" aria-label={`${label} time`} value={slot.time} onChange={(event) => {
                    if (event.target.value) save({ time: event.target.value })
                  }} />
                </div>
              })}
            </Card>
            <Card title="AI in the app" desc="Which command-line tool answers the app's own AI features. Both use your existing login; the app asks them only when you press a button.">
              <label className="flex flex-wrap items-center gap-2 text-[12.5px]">
                <span className="text-muted">“Update context” runs with</span>
                <select className={input} value={s.settings.contextEngine} onChange={(e) => act(api.saveSettings({ contextEngine: e.target.value as 'claude' | 'codex' }))}>
                  <option value="codex">Codex · GPT-5.6 Luna, medium</option>
                  <option value="claude">Claude Code · Haiku 5.5, medium</option>
                </select>
                <span className="text-[11.5px] text-faint">file edits inside the vault only, reviewed by you</span>
              </label>
              <label className="flex flex-wrap items-center gap-2 mt-3 text-[12.5px]">
                <span className="text-muted">Estimates, planning in words and the wrap-up ask</span>
                <select className={input} value={s.settings.askEngine} onChange={(e) => act(api.saveSettings({ askEngine: e.target.value as 'claude' | 'codex' }))}>
                  <option value="claude">Claude Code · Haiku 5.5, medium</option>
                  <option value="codex">Codex · GPT-5.6 Luna, medium</option>
                </select>
                <span className="text-[11.5px] text-faint">gets only the question's text and can't change anything (Codex runs read-only from an empty folder)</span>
              </label>
              {(s.settings.askEngine === 'codex' || s.settings.contextEngine === 'codex') && (
                <p className="mt-2 text-[11.5px] text-warn">Codex may still load tools from its own plugins; Claude is the safer choice for questions.</p>
              )}
            </Card>
            </>
          )}
          {page === 'mail' && <MailSettings />}
          {page === 'areas' && (
            <>
            <Card title="Todo headings → areas" desc={`Every heading from ${TODOS_FILE}. Click a colour to assign it; sub-headings inherit from their parent unless you set them. The number is how many tasks sit directly under the heading.`}>
              <HeadingMap prefs={prefs} setPrefs={setPrefs} />
            </Card>
            <Card title="Areas" desc="Add or remove areas; set colour, calendar, which of your calendar events (e.g. “Thesis Deep Work”) get filled, and the windows each area is planned in. Training is an area like the others, with a gap around it.">
              {!s.vault.preferencesFileExists && (
                <div className="mb-3 text-[12px] bg-warn-soft text-warn px-3 py-2 rounded-md">
                  Using built-in defaults. Click “Create preferences file” to save them as {PREFERENCES_FILE} in your vault (readable by Claude and Codex too).
                </div>
              )}
              <AreaSettings prefs={prefs} setPrefs={setPrefs} calendars={calendars} />
            </Card>
            </>
          )}
          {page === 'schedule' && (
            <>
            <Card title="Who plans" desc="The rules below shape a plan either way.">
              {(
                [
                  ['manual', 'Me (recommended)', 'Nothing is placed on its own. You make events and time blocks, which go to your calendar at once; the calendar’s Plan panel proposes more when you ask.'],
                  ['auto', 'The planner', 'Tasks are placed automatically and re-planned each morning; Sync writes the blocks after you review them.']
                ] as const
              ).map(([key, label, hint]) => (
                <label key={key} className="flex items-start gap-2 py-1 text-[12.5px]">
                  <input type="radio" className="mt-0.5" checked={(s.settings.planning ?? 'manual') === key} onChange={() => act(api.saveSettings({ planning: key }))} />
                  <span>
                    {label}
                    <span className="block text-[11.5px] text-faint">{hint}</span>
                  </span>
                </label>
              ))}
            </Card>
            <Card title="Working hours & rules" desc="The scheduler only places work inside these hours (training uses its own windows).">
              <div className="grid grid-cols-7 @max-5xl:grid-cols-4 @max-2xl:grid-cols-2 gap-2">
                {DAYS.map((d) => {
                  const wh = prefs.workingHours[d]
                  return (
                    <div key={d} className="rounded-md border border-line p-2 text-[12px]">
                      <label className="flex items-center gap-1.5 font-medium capitalize">
                        <input
                          type="checkbox"
                          checked={Boolean(wh)}
                          onChange={(e) => setPrefs({ ...prefs, workingHours: { ...prefs.workingHours, [d]: e.target.checked ? ['09:00', '18:00'] : null } })}
                        />
                        {d}
                      </label>
                      {wh && (
                        <div className="flex flex-col gap-1 mt-1.5">
                          <input type="time" className={input} value={wh[0]} onChange={(e) => setPrefs({ ...prefs, workingHours: { ...prefs.workingHours, [d]: [e.target.value, wh[1]] } })} />
                          <input type="time" className={input} value={wh[1]} onChange={(e) => setPrefs({ ...prefs, workingHours: { ...prefs.workingHours, [d]: [wh[0], e.target.value] } })} />
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
              <div className="grid grid-cols-4 @max-4xl:grid-cols-2 gap-3 mt-4 text-[12px]">
                <Dur label="Buffer between blocks" value={prefs.bufferMinutes} onChange={(v) => setPrefs({ ...prefs, bufferMinutes: v })} />
                <Dur label="Shortest chunk" value={prefs.minChunkMinutes} onChange={(v) => setPrefs({ ...prefs, minChunkMinutes: v })} />
                <Dur label="Max deep work / day" value={prefs.maxDeepWorkMinutesPerDay} onChange={(v) => setPrefs({ ...prefs, maxDeepWorkMinutesPerDay: v })} />
                <Num label="Days synced to calendar" value={prefs.syncDays} onChange={(v) => setPrefs({ ...prefs, syncDays: v })} />
              </div>
            </Card>
            <Card title="Scheduling strategy" desc="How tasks are ranked and how time is divided between areas.">
              <StrategySettings prefs={prefs} setPrefs={setPrefs} />
            </Card>
            <Card title="Day rules" desc="Rules for some days, e.g. a lighter half-day or no evening work. Change them here whenever your routine changes; the planner applies them on the next re-plan.">
              <DayRules prefs={prefs} setPrefs={setPrefs} />
            </Card>
            <Card title="Planning rules" desc="How the planner fills your days, when you ask it to plan or when it plans on its own.">
              <div className="grid grid-cols-4 @max-4xl:grid-cols-2 gap-3 text-[12px]">
                <Dur label="Max work / weekday" value={prefs.dailyMaxMinutes.weekday} onChange={(v) => setPrefs({ ...prefs, dailyMaxMinutes: { ...prefs.dailyMaxMinutes, weekday: v } })} />
                <Dur label="Max work / weekend day" value={prefs.dailyMaxMinutes.weekend} onChange={(v) => setPrefs({ ...prefs, dailyMaxMinutes: { ...prefs.dailyMaxMinutes, weekend: v } })} />
                <Dur label="Max on one task / day" value={prefs.maxTaskMinutesPerDay} onChange={(v) => setPrefs({ ...prefs, maxTaskMinutesPerDay: v })} />
                <Dur label="Longest block" value={prefs.maxBlockMinutes} onChange={(v) => setPrefs({ ...prefs, maxBlockMinutes: v })} />
                <Dur label="Gap after deep work" value={prefs.deepWorkBufferMinutes} onChange={(v) => setPrefs({ ...prefs, deepWorkBufferMinutes: v })} />
                <Num label="Finish deadlines early by (days)" value={prefs.deadlineSlackDays} onChange={(v) => setPrefs({ ...prefs, deadlineSlackDays: v })} />
                <Num label="Overdue becomes stale after (days)" value={prefs.staleOverdueDays} onChange={(v) => setPrefs({ ...prefs, staleOverdueDays: v })} />
                <Dur label="Checked-off task block, 0 = off" value={prefs.completedTaskMinutes} onChange={(v) => setPrefs({ ...prefs, completedTaskMinutes: v })} />
              </div>
              <div className="mt-4 text-[12px]">
                <div className="text-muted mb-1.5">Protected breaks (each floats to the first free stretch in its window)</div>
                {prefs.breaks.map((b, i) => {
                  const setBreak = (patch: Partial<typeof b>) => setPrefs({ ...prefs, breaks: prefs.breaks.map((x, j) => (j === i ? { ...x, ...patch } : x)) })
                  return (
                    <div key={i} className="flex flex-wrap items-center gap-2 mb-1.5">
                      <input className={`${input} w-28`} value={b.label} onChange={(e) => setBreak({ label: e.target.value })} />
                      <input type="time" className={input} value={b.window[0]} onChange={(e) => setBreak({ window: [e.target.value, b.window[1]] })} />–
                      <input type="time" className={input} value={b.window[1]} onChange={(e) => setBreak({ window: [b.window[0], e.target.value] })} />
                      <DurationInput value={b.minutes} onChange={(v) => setBreak({ minutes: v || 30 })} />
                      <span className="text-faint">hh:mm</span>
                      <Button kind="danger" onClick={() => setPrefs({ ...prefs, breaks: prefs.breaks.filter((_, j) => j !== i) })}>Remove</Button>
                    </div>
                  )
                })}
                <Button onClick={() => setPrefs({ ...prefs, breaks: [...prefs.breaks, { label: 'Break', window: ['15:00', '17:00'], minutes: 20 }] })}>Add break</Button>
              </div>
            </Card>
            </>
          )}
        </div>
        </div>
      </div>
    </div>
  )
}

function Card({ title, desc, children }: { title: string; desc?: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="text-[17px] font-semibold">{title}</h2>
      {desc && <p className="text-[13px] text-muted mt-1 mb-4 leading-relaxed">{desc}</p>}
      <div className="rounded-2xl border border-line bg-panel p-5 @max-3xl:p-3 min-w-0">{children}</div>
    </section>
  )
}

/** Minutes shown and typed as hh:mm. */
function Dur({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-muted">{label} (hh:mm)</span>
      <DurationInput className="w-full" value={value} onChange={(v) => onChange(v ?? 0)} />
    </label>
  )
}

function Num({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-muted">{label}</span>
      <input type="number" className={input} value={value} onChange={(e) => onChange(Number(e.target.value) || 0)} />
    </label>
  )
}
