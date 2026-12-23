import type { CalendarBundle } from '@shared/calendar-bundles'
import { Fragment, useEffect, useRef, useState } from 'react'
import { AlertTriangle, Bell, BookOpen, House, MessageSquare, PanelLeftClose, PanelLeftOpen, FileText, Inbox, ListChecks, Settings as Cog, TrendingUp, Wand2, type LucideProps } from 'lucide-react'
import { isChatShortcut } from '@/lib/assistantChat'
import { api } from '@/lib/api'
import { act, bootstrap, useStore, type View } from '@/store/app'
import { cx } from '@/lib/util'
import { RootLogo } from '@/components/RootLogo'
import { Toasts } from '@/components/Toasts'
import { CommandPalette } from '@/components/CommandPalette'
import { ContextUpdate } from '@/components/ContextUpdate'
import { Calendar } from '@/views/Calendar'
import { AssistantChat } from '@/components/AssistantChat'
import { Brief } from '@/views/Brief'
import { Tasks } from '@/views/Tasks'
import { InboxView } from '@/views/Inbox'
import { Docs } from '@/views/Docs'
import { Review } from '@/views/Review'
import { Projects } from '@/views/Projects'
import { ProjectGroup, RailProjects } from '@/components/projects/ProjectNav'
import { Settings } from '@/views/Settings'
import { checklistSteps, useOpenSettings } from '@/components/SetupPanel'
import { Setup } from '@/components/Setup'
import { Alerts, alertItems } from '@/views/Alerts'

/** Calendar glyph with today's day of the month. */
function TodayIcon({ size = 15 }: LucideProps) {
  const [day, setDay] = useState(new Date().getDate())
  useEffect(() => {
    const t = setInterval(() => setDay(new Date().getDate()), 60_000)
    return () => clearInterval(t)
  }, [])
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round">
      <rect x="2.5" y="3.5" width="19" height="19" rx="3" />
      <path d="M2.5 8h19" />
      <text x="12" y="20" textAnchor="middle" fontSize={day > 9 ? 11.5 : 13} fontWeight="800" fill="currentColor" stroke="none" fontFamily="-apple-system, system-ui, sans-serif">
        {day}
      </text>
    </svg>
  )
}

/** Sidebar order. Groups are drawn as a labelled section (extra space in the icon rail); group 0 (Home) has no label. ⌘ shortcuts follow the order. */
const GROUPS = ['', 'Organize', 'Insights']
const NAV: { view: View; label: string; icon: (p: LucideProps) => React.ReactNode; key: string; group: number }[] = [
  { view: 'brief', label: 'Home', icon: House, key: '1', group: 0 },
  { view: 'calendar', label: 'Calendar', icon: TodayIcon, key: '2', group: 1 },
  { view: 'tasks', label: 'Tasks', icon: ListChecks, key: '3', group: 1 },
  { view: 'inbox', label: 'Inbox', icon: Inbox, key: '4', group: 1 },
  { view: 'alerts', label: 'Alerts', icon: Bell, key: '5', group: 2 },
  { view: 'docs', label: 'Docs', icon: BookOpen, key: '6', group: 2 },
  { view: 'review', label: 'Review', icon: TrendingUp, key: '7', group: 2 }
]

const RAIL_KEY = 'sidebar'
/** A source-list row: green icon, filled green with white text when selected. */
const navRow = (on: boolean, rail: boolean) => cx(
  'group relative w-full flex items-center gap-2.5 h-[30px] rounded-md text-left shrink-0',
  rail ? 'justify-center px-0' : 'px-2.5',
  on ? 'bg-accent-btn text-white' : 'text-ink hover:bg-hover [&>svg]:text-accent'
)

/** Below this window width the sidebar shrinks to icons unless the user expanded it. */
const RAIL_BELOW = 900

function useSidebar(): [boolean, () => void] {
  const [width, setWidth] = useState(window.innerWidth)
  const [pref, setPref] = useState<'auto' | 'rail' | 'full'>(() => {
    try {
      const v = localStorage.getItem(RAIL_KEY)
      return v === 'rail' || v === 'full' ? v : 'auto'
    } catch {
      return 'auto'
    }
  })
  useEffect(() => {
    const onResize = () => setWidth(window.innerWidth)
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])
  const rail = pref === 'rail' || (pref === 'auto' && width < RAIL_BELOW)
  const toggle = () => {
    // Back to automatic when the choice matches what the width would pick anyway.
    const next = rail === width < RAIL_BELOW ? (rail ? 'full' : 'rail') : 'auto'
    setPref(next)
    try {
      localStorage.setItem(RAIL_KEY, next)
    } catch {
      /* per-device convenience only */
    }
  }
  return [rail, toggle]
}

export function App() {
  const { state, view, go } = useStore()
  const openSettings = useOpenSettings()
  const [chatBundles, setChatBundles] = useState<CalendarBundle[]>([])
  const [chatOpen, setChatOpen] = useState(false)
  const chatOpener = useRef<HTMLElement | null>(null)
  const openChat = () => {
    chatOpener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    setChatOpen(true)
  }
  const closeChat = () => {
    setChatOpen(false)
    requestAnimationFrame(() => chatOpener.current?.focus())
  }
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!isChatShortcut(event)) return
      event.preventDefault()
      if (chatOpen) closeChat()
      else openChat()
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('open-chat', openChat)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('open-chat', openChat)
    }
  }, [chatOpen])
  const [reviewCount, setReviewCount] = useState(0)
  const setupIncomplete = state && !state.settings.checklistDismissed && checklistSteps(state, openSettings, go).some((step) => !step.done)
  const [palette, setPalette] = useState(false)
  const [contextOpen, setContextOpen] = useState(false)
  const [contextDraft, setContextDraft] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [rail, toggleRail] = useSidebar()
  const [errorsOpen, setErrorsOpen] = useState(false)

  // The projects again after every change to the vault. An edit to a dashboard page alone doesn't announce itself:
  // Refresh in the view reads it.
  const vault = state?.vault
  const loadProjects = useStore((st) => st.loadProjects)
  useEffect(() => {
    if (vault) void act(loadProjects())
  }, [vault, loadProjects])

  // Which screens get used (the usage log keeps only the view's name).
  useEffect(() => {
    void api.track('view', view).catch(() => {})
  }, [view])

  // Views can open Update context with a ready-made instruction.
  useEffect(() => {
    const open = (e: Event) => {
      setContextDraft(String((e as CustomEvent).detail ?? ''))
      setContextOpen(true)
    }
    window.addEventListener('open-context-update', open)
    return () => window.removeEventListener('open-context-update', open)
  }, [])

  useEffect(() => {
    bootstrap().catch((e) => setError(String(e?.message ?? e)))
    const onKey = (e: KeyboardEvent) => {
      if (!e.metaKey) return
      if (e.key === 'k') {
        e.preventDefault()
        setPalette((p) => !p)
      }
      const item = NAV.find((n) => n.key === e.key)
      if (item) {
        e.preventDefault()
        go(item.view)
      }
      if (e.key === 'u') {
        e.preventDefault()
        setContextOpen(true)
      }
      if (e.key === ',') {
        e.preventDefault()
        go('settings')
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [go])

  if (error) return <div className="p-10 text-danger">Failed to start: {error}</div>
  if (!state) return <div className="h-full grid place-items-center text-muted">Loading vault…</div>

  const inboxCount = state.vault.inbox.length + state.newTaskIds.length
  const alerts = alertItems(state.plan.warnings, state.vault.tasks)
  const urgent = alerts.some((a) => a.group === 'overdue' || a.group === 'risk')

  return (
    <div className="h-full flex">
      {/* The rail fits the macOS window buttons with equal space each side (trafficLightPosition x 12 in electron/main/index.ts). */}
      <aside className={cx('shrink-0 border-r border-line bg-sidebar flex flex-col overflow-y-auto overflow-x-hidden', rail ? 'w-[84px]' : 'w-[216px]')}>
        <div className="drag-region h-12 shrink-0" />
        <div className={cx('pb-3 flex items-center gap-2 text-[13px] font-semibold', rail ? 'justify-center' : 'px-4')}>
          {rail ? (
            <button onClick={toggleRail} className="hit p-1 rounded-md text-muted hover:text-ink hover:bg-hover" title="Expand the sidebar">
              <PanelLeftOpen size={15} />
            </button>
          ) : (
            <>
              <RootLogo /> <span className="flex-1 truncate">AI Center</span>
              <button onClick={toggleRail} className="hit text-faint hover:text-ink" title="Collapse the sidebar">
                <PanelLeftClose size={14} />
              </button>
            </>
          )}
        </div>
        <nav className="px-2 flex flex-col gap-0.5">
          {NAV.map(({ view: v, label, icon: Icon, key, group }, idx) => {
            const count = v === 'brief' ? reviewCount : v === 'inbox' && inboxCount > 0 ? inboxCount : v === 'alerts' && alerts.length > 0 ? alerts.length : 0
            const countClass = view === v ? 'text-white' : v === 'alerts' && urgent ? 'text-danger' : 'text-muted'
            return (
              <Fragment key={v}>
              {idx > 0 && NAV[idx - 1].group !== group &&
                (rail ? (
                  <div className="h-2.5 shrink-0" />
                ) : (
                  <div className="px-2.5 pt-3.5 pb-1 text-[11px] font-semibold text-muted">{GROUPS[group]}</div>
                ))}
              <button
                onClick={() => go(v)}
                title={rail ? `${label}${count ? ` (${count})` : ''} · ⌘${key}` : undefined}
                className={navRow(view === v, rail)}
              >
                <Icon size={15} />
                {rail ? (
                  count > 0 && <span className={cx('absolute top-0 right-0.5 text-[9.5px] leading-none', countClass)}>{count}</span>
                ) : (
                  <>
                    <span className="flex-1 truncate">{label}</span>
                    {count > 0 && <span className={cx('text-[11px]', countClass)}>{count}</span>}
                    <span className={cx('text-[10px] opacity-0 group-hover:opacity-100', view === v ? 'text-white' : 'text-muted')}>⌘{key}</span>
                  </>
                )}
              </button>
              </Fragment>
            )
          })}
        </nav>
        <div className="px-2 flex flex-col gap-0.5">{rail ? <RailProjects rowClass={navRow} /> : <ProjectGroup rowClass={navRow} />}</div>
        <div className="flex-1 min-h-4" />
        <div className="px-2 pb-3 flex flex-col gap-0.5">
          <button onClick={() => setContextOpen(true)} className={navRow(false, rail)} title="Tell the AI what changed (⌘U)">
            <Wand2 size={15} />
            {!rail && <><span className="flex-1 truncate">Update context</span><span className="text-[10px] text-muted">⌘U</span></>}
          </button>
          <button onClick={openChat} aria-haspopup="dialog" title="Ask your vault · ⌘J" className={navRow(false, rail)}>
            <MessageSquare size={15} />
            {!rail && <><span className="flex-1 truncate">Ask your vault</span><span className="text-[10px] text-muted">⌘J</span></>}
          </button>
          <button onClick={() => go('settings')} title={rail ? 'Settings · ⌘,' : undefined} className={navRow(view === 'settings', rail)}>
            <Cog size={15} />
            {!rail && <span className="truncate">Settings</span>}
            {setupIncomplete && <span title="Setup incomplete" aria-label="Setup incomplete" className={cx('size-1.5 rounded-full', view === 'settings' ? 'bg-white' : 'bg-accent')} />}
          </button>
          {!rail && (
            <div className="px-2.5 pt-2 text-[11px] text-muted leading-snug">
              <div className="truncate" title={state.vault.vaultPath}>
                {state.vault.vaultPath.includes('.dev-vault') ? 'Dev vault (copy)' : 'AI Center vault'}
              </div>
              <div className="truncate">{state.calendar.connected ? 'Calendar connected' : 'Calendar not connected'}</div>
              <div className="pt-1">⌘K to search</div>
            </div>
          )}
        </div>
      </aside>
      <main className="@container flex-1 min-w-0 overflow-hidden flex flex-col">
        {state.vault.errors.length > 0 && (
          <div className="bg-warn-soft text-warn px-5 py-2 text-[12px] flex gap-2 items-start">
            <div className={cx('flex-1 min-w-0 break-words', !errorsOpen && 'line-clamp-2')}>{state.vault.errors.join(' · ')}</div>
            <button onClick={() => setErrorsOpen(!errorsOpen)} className="shrink-0 underline">
              {errorsOpen ? 'less' : 'more'}
            </button>
          </div>
        )}
        <div hidden={view !== 'brief'} className={cx(view === 'brief' && 'flex flex-1 min-h-0 flex-col')}><Brief onReviewCount={setReviewCount} onOpenChat={openChat} /></div>
        {view === 'calendar' && <Calendar chatBundles={chatOpen ? chatBundles : undefined} />}
        {view === 'tasks' && <Tasks />}
        {view === 'alerts' && <Alerts />}
        {view === 'inbox' && <InboxView />}
        {view === 'docs' && <Docs />}
        {view === 'review' && <Review />}
        {view === 'projects' && <Projects />}
        {view === 'settings' && <Settings />}
      </main>
      <AssistantChat key={state.vault.vaultPath} open={chatOpen} close={closeChat} view={view} onBundles={setChatBundles} />
      {palette && <CommandPalette onClose={() => setPalette(false)} onUpdateContext={() => (setContextDraft(''), setContextOpen(true))} />}
      {contextOpen && <ContextUpdate initialText={contextDraft} onClose={() => (setContextOpen(false), setContextDraft(''))} />}
      {state.settings.setupDone === false && <Setup />}
      <Toasts />
    </div>
  )
}
