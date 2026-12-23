// A project's workspace before its chat exists: a placeholder and a read-only side panel.
import { useState } from 'react'
import { ArrowUp, ChevronDown, ExternalLink, FileText, MessageSquare, Plus, Check, X } from 'lucide-react'
import { inProject, type ProjectDashboard } from '@shared/dashboard'
import { dashboardPageFile, hubFile } from '@shared/paths'
import { dueDay, isOverdue } from '@shared/deadline'
import { dayWords } from '@shared/tokens'
import { isoDate } from '@shared/time'
import { api } from '@/lib/api'
import { act, useStore } from '@/store/app'
import { deadlines, projectTasks } from '@/lib/dashboard'
import { cx } from '@/lib/util'
import { Button, Segmented } from '@/components/ui'

export const openUpComputer = () => void act(api.openUpComputer())

export function Workspace({ project, installed }: { project: ProjectDashboard; installed: boolean }) {
  return (
    <div className="relative flex min-w-0 flex-1 flex-col bg-window">
      <div className="flex min-h-0 flex-1 items-center justify-center overflow-y-auto p-6">
        <div className="max-w-[390px] text-center">
          <div className="mx-auto mb-3 grid size-10 place-items-center rounded-xl bg-accent-soft text-accent"><MessageSquare size={20} /></div>
          <span className="mb-2.5 inline-block rounded-md bg-sunken px-2 py-0.5 text-[11px] font-semibold text-muted">Coming in stage 2</span>
          <h2 className="mb-1.5 text-[15px] font-semibold break-words">Chat for {project.label} isn’t connected yet</h2>
          {installed ? (
            <>
              <p className="mb-3.5 leading-normal text-muted">This project’s threads and agents will show here. Until then, work with them in Up.computer. The side panel already shows the project’s tasks, files and results.</p>
              <Button onClick={openUpComputer}><ExternalLink size={14} />Open in Up.computer</Button>
            </>
          ) : (
            <>
              <p className="mb-3.5 leading-normal text-muted">Project threads and agents run in Up.computer, a separate app. It isn’t installed on this Mac. To use it, download it from:</p>
              <span className="rounded-md bg-sunken px-2 py-0.5 font-mono text-[12px] select-all">up.computer/download</span>
            </>
          )}
        </div>
      </div>
      {/* The composer of stage 2, off. */}
      <div className="px-6 pb-4 opacity-55">
        <div className="mx-auto max-w-(--size-chat-lane) rounded-(--radius-composer) bg-raised px-4 pt-3 pb-2 shadow-(--shadow-composer)">
          <textarea disabled aria-label="Message" placeholder="Not connected yet" className="h-11 w-full resize-none bg-transparent text-[13.5px] outline-none" />
          <div className="flex items-center gap-1.5">
            <Button kind="ghost" disabled title="Attach a vault file"><Plus size={14} /></Button>
            <span className="inline-flex h-6 items-center gap-1 rounded-md bg-sunken px-2 text-[12px] text-muted">Project lead <ChevronDown size={12} /></span>
            <span className="flex-1" />
            <button disabled aria-label="Send" className="grid size-7 place-items-center rounded-full bg-line-strong text-white"><ArrowUp size={14} /></button>
          </div>
        </div>
      </div>
    </div>
  )
}

type Tab = 'tasks' | 'files' | 'results'

/** Read-only: the circle is a display slot the size of the checkbox it may get later. */
export function SidePanel({ project, onClose }: { project: ProjectDashboard; onClose: () => void }) {
  const s = useStore((st) => st.state)!
  const [tab, setTab] = useState<Tab>('tasks')
  const open = projectTasks(s.vault.tasks, project)
  const dated = deadlines(s.vault.tasks, project)
  const ordered = [...dated, ...open.filter((t) => !dated.includes(t))]
  const done = s.vault.tasks.filter((t) => inProject(t, project) && t.done && t.status !== 'canceled')
  const row = 'flex items-start gap-2 border-t border-line first:border-t-0 px-1 py-1.5 text-[12.5px]'
  const sect = 'mx-0.5 mt-2.5 mb-1 text-[11px] font-semibold text-muted'
  const none = (text: string) => <p className="pt-2 text-muted">{text}</p>
  return (
    <>
      <div className="absolute inset-0 z-10 hidden bg-black/25 dark:bg-black/55 @max-3xl:block" onClick={onClose} />
      <aside aria-label="Project side panel" className="flex w-(--size-side-panel) shrink-0 flex-col border-l border-line bg-panel-side min-h-0 @max-3xl:absolute @max-3xl:inset-y-0 @max-3xl:right-0 @max-3xl:z-20 @max-3xl:w-[calc(100%-48px)] @max-3xl:max-w-[340px] @max-3xl:shadow-pop">
        <div className="flex items-center gap-1.5 px-2.5 pt-2.5 pb-2">
          <Segmented<Tab> label="Side panel" value={tab} onChange={setTab} options={[{ key: 'tasks', label: 'Tasks' }, { key: 'files', label: 'Files' }, { key: 'results', label: 'Results' }]} />
          <span className="flex-1" />
          <Button kind="ghost" onClick={onClose} title="Close side panel"><X size={14} /></Button>
        </div>
        <div className="flex-1 overflow-y-auto px-3 pb-3.5">
          {tab === 'tasks' && (!open.length && !done.length ? none(`No open tasks under a heading for “${project.label}”.`) : (
            <>
              <div className={sect}>Open · {open.length}</div>
              {ordered.map((t) => (
                <div key={t.id} className={row}>
                  <span aria-hidden="true" className="mt-0.5 size-3.5 shrink-0 rounded-full border-[1.5px] border-line-strong" />
                  <span className="min-w-0 flex-1 break-words">
                    {t.title}
                    {t.due && !t.dueFromParent && <span className={cx('block text-[11px]', isOverdue(t) ? 'text-danger' : 'text-muted')}>{isOverdue(t) ? 'Overdue · ' : 'due '}{dayWords(dueDay(t), new Date())}</span>}
                  </span>
                </div>
              ))}
              {done.length > 0 && <div className={sect}>Done · {done.length}</div>}
              {done.slice(0, 10).map((t) => (
                <div key={t.id} className={row}>
                  <span aria-hidden="true" className="mt-0.5 grid size-3.5 shrink-0 place-items-center rounded-full bg-ok text-panel"><Check size={9} /></span>
                  <span className="min-w-0 flex-1 break-words text-muted">{t.title}</span>
                </div>
              ))}
              <button className="mx-0.5 mt-2.5 text-[12px] font-medium text-accent" onClick={() => (open[0] ? useStore.getState().openTask(open[0].id) : useStore.getState().go('tasks'))}>Open in Tasks</button>
            </>
          ))}
          {tab === 'files' && (
            <>
              <div className={sect}>projects/</div>
              {project.files.map((f) => (
                <div key={f.path} className={row}>
                  <FileText size={14} className="mt-px shrink-0 text-muted" />
                  <span className="min-w-0 flex-1 break-words">
                    {f.path.replace(/^projects\//, '')}
                    <span className="block text-[11px] text-muted">{f.path === hubFile(project.id) ? 'hub · ' : f.path === dashboardPageFile(project.id) ? 'own dashboard page · ' : ''}edited {dayWords(isoDate(new Date(f.modified)), new Date())}</span>
                  </span>
                </div>
              ))}
            </>
          )}
          {tab === 'results' && (!project.results.length ? none('No results for this project.') : project.results.map((r) => (
            <div key={r.path} className={row}>
              <Check size={14} className="mt-px shrink-0 text-accent" />
              <span className="min-w-0 flex-1 break-words">{r.title}<span className="block text-[11px] text-muted">{r.source} · {r.created.slice(0, 10)}</span></span>
            </div>
          )))}
        </div>
      </aside>
    </>
  )
}
