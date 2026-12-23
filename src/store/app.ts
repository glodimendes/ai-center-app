import { create } from 'zustand'
import type { AppState } from '@shared/api'
import type { DashboardList } from '@shared/dashboard'
import { setTrips } from '@shared/zones'
import { api } from '@/lib/api'
import { MODES, type CalMode } from '@/lib/calendar'
import { selection, type Renamed } from '@/lib/taskMeta'

export type View = 'brief' | 'calendar' | 'tasks' | 'alerts' | 'inbox' | 'docs' | 'review' | 'projects' | 'settings'

const MODE_KEY = 'calendar-mode'
function savedMode(): CalMode {
  try {
    const v = localStorage.getItem(MODE_KEY)
    return MODES.find((m) => m.key === v)?.key ?? 'week'
  } catch {
    return 'week'
  }
}

interface Toast {
  id: number
  text: string
  kind: 'info' | 'error'
  action?: { label: string; run: () => void }
}

interface Store {
  state: AppState | null
  view: View
  /** The calendar's date, also the week Review shows (yyyy-mm-dd). */
  day: string
  calMode: CalMode
  setCalMode: (m: CalMode) => void
  openCalendar: (day: string, mode?: CalMode) => void
  /** The calendar's planning panel. */
  planOpen: boolean
  setPlanOpen: (open: boolean) => void
  selectedBlockId: string | null
  /** The task whose details the Tasks view shows. */
  taskId: string | null
  /** `line`: of the row clicked. */
  selectTask: (id: string | null, line?: number) => void
  openTask: (id: string) => void
  /** A rename of the shown task: ids carry the title, so the pane follows it to the new one. */
  renamed: Renamed | null
  noteRename: (r: Renamed | null) => void
  /** The missed item Home linked to, marked in Review. */
  missedFocus: { week: string; index: number } | null
  showMissed: (week: string, index: number) => void
  docPath: string | null
  /** The projects, for the sidebar and the Projects view; null until first read. */
  projects: DashboardList | null
  loadProjects: () => Promise<void>
  projectId: string | null
  openProject: (id: string) => void
  toasts: Toast[]
  setState: (s: AppState) => void
  go: (v: View) => void
  setDay: (d: string) => void
  selectBlock: (id: string | null) => void
  openDoc: (path: string) => void
  toast: (text: string, kind?: Toast['kind'], action?: Toast['action']) => void
  dismiss: (id: number) => void
}

const todayISO = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

// Only the latest read counts.
let projectReads = 0

export const useStore = create<Store>((set, get) => ({
  state: null,
  view: 'brief',
  day: todayISO(),
  calMode: savedMode(),
  setCalMode: (calMode) => {
    try {
      localStorage.setItem(MODE_KEY, calMode)
    } catch {
      /* per-device convenience only */
    }
    set({ calMode, selectedBlockId: null })
  },
  openCalendar: (day, mode) => {
    if (mode) get().setCalMode(mode)
    // The selection survives: a link may open the calendar on a block.
    set({ day, view: 'calendar', planOpen: false })
  },
  planOpen: false,
  setPlanOpen: (planOpen) => set({ planOpen, ...(planOpen ? { selectedBlockId: null } : {}) }),
  selectedBlockId: null,
  taskId: null,
  selectTask: (taskId, line) => set(selection(taskId, get().renamed, line)),
  openTask: (taskId) => set({ taskId, renamed: null, view: 'tasks' }),
  projects: null,
  loadProjects: async () => {
    const call = ++projectReads
    const projects = await api.dashboards()
    if (call === projectReads) set({ projects })
  },
  projectId: null,
  openProject: (projectId) => set({ projectId, view: 'projects' }),
  renamed: null,
  noteRename: (renamed) => set({ renamed }),
  missedFocus: null,
  showMissed: (week, index) => set({ view: 'review', day: todayISO(), selectedBlockId: null, missedFocus: { week, index } }),
  docPath: null,
  toasts: [],
  setState: (state) => {
    // Dates in a planned trip are read in its zone, here as in the main process.
    setTrips(state.settings.trips)
    set({ state })
  },
  go: (view) => set({ view, missedFocus: null }),
  setDay: (day) => set({ day, selectedBlockId: null }),
  selectBlock: (selectedBlockId) => set({ selectedBlockId }),
  openDoc: (docPath) => set({ docPath, view: 'docs' }),
  toast: (text, kind = 'info', action) => {
    const id = Date.now() + Math.random()
    set({ toasts: [...get().toasts, { id, text, kind, action }] })
    setTimeout(() => get().dismiss(id), kind === 'error' || action ? 7000 : 3500)
  },
  dismiss: (id) => set({ toasts: get().toasts.filter((t) => t.id !== id) })
}))

/** Run an API call, surfacing failures as a toast. */
export async function act<T>(p: Promise<T>, ok?: string): Promise<T | undefined> {
  try {
    const out = await p
    if (ok) useStore.getState().toast(ok)
    return out
  } catch (err) {
    useStore.getState().toast((err as Error).message, 'error')
    return undefined
  }
}

export async function bootstrap() {
  // A failed call nobody awaited with act() still tells the user instead of vanishing.
  window.addEventListener('unhandledrejection', (e) => {
    const msg = (e.reason as Error)?.message ?? String(e.reason)
    useStore.getState().toast(msg, 'error')
  })
  const s = await api.getState()
  useStore.getState().setState(s)
  window.api.onState((next) => useStore.getState().setState(next))
}
