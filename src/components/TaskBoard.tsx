import { areaColor } from '@/lib/areaColor'
import { useState } from 'react'
import { isOverdue, dueDay } from '@shared/deadline'
import type { Task } from '@shared/types'
import { api } from '@/lib/api'
import { act, useStore } from '@/store/app'
import { dropPatch, groupTasks, statusOf, type GroupBy } from '@/lib/taskGroups'
import { categoryOf, cx, inlineMd } from '@/lib/util'
import { shortDay } from '@shared/tokens'
import { TaskRow } from './TaskRow'
import { Dot, Popover } from './ui'

const SHOWN = 40

/** The tasks as columns; dragging a card sets its status or priority. */
export function TaskBoard({ tasks, by, showDone }: { tasks: Task[]; by: GroupBy; showDone: boolean }) {
  const s = useStore((st) => st.state)!
  const [over, setOver] = useState<string | null>(null)
  const columns = groupTasks(tasks, by, s.vault.preferences.categories, showDone)
  const drop = (column: string, taskId: string) => {
    const t = s.vault.tasks.find((x) => x.id === taskId)
    const patch = dropPatch(by, column)
    if (!t || !patch || (by === 'status' ? statusOf(t) : t.priority) === column) return
    void act(api.patchTask(taskId, patch))
  }
  return (
    <div className="flex-1 min-h-0 flex gap-3 overflow-x-auto px-5 @max-3xl:px-2 py-4">
      {columns.map((c) => (
        <section
          key={c.key}
          onDragOver={(e) => {
            if (!dropPatch(by, c.key) || !e.dataTransfer.types.includes('application/x-task')) return
            e.preventDefault()
            setOver(c.key)
          }}
          onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setOver(null)}
          onDrop={(e) => {
            setOver(null)
            drop(c.key, e.dataTransfer.getData('application/x-task'))
          }}
          className={cx('w-64 shrink-0 flex flex-col min-h-0 rounded-xl bg-sunken/60', over === c.key && 'ring-2 ring-accent')}
        >
          <h3 className="flex items-center gap-2 px-3 py-2 text-[12.5px] font-semibold">
            {by === 'area' && <Dot color={areaColor(s, c.key)} />} {c.label} <span className="font-normal text-faint">{c.tasks.length}</span>
          </h3>
          <div className="flex-1 overflow-y-auto px-2 pb-2 flex flex-col gap-1.5">
            {c.tasks.slice(0, SHOWN).map((t) => (
              <Card key={t.id} task={t} movable={by !== 'area'} />
            ))}
            {Boolean(c.hidden) && <div className="px-1 text-[11px] text-faint">{c.hidden} hidden (⋯ → Show done tasks)</div>}
            {c.tasks.length > SHOWN &&<div className="px-1 text-[11px] text-faint">{c.tasks.length - SHOWN} more in the list view</div>}
          </div>
        </section>
      ))}
    </div>
  )
}

function Card({ task, movable }: { task: Task; movable: boolean }) {
  const s = useStore((st) => st.state)!
  const [open, setOpen] = useState(false)
  const cat = categoryOf(s, task.category)
  const parent = task.parentId ? s.vault.tasks.find((t) => t.id === task.parentId) : undefined
  return (
    <div className="relative shrink-0">
      <button
        draggable={movable}
        onDragStart={(e) => e.dataTransfer.setData('application/x-task', task.id)}
        onClick={() => setOpen(!open)}
        className={cx('w-full text-left rounded-lg border border-line bg-panel px-2.5 py-2 hover:border-accent', movable && 'cursor-grab', task.done && 'opacity-60')}
      >
        <div className={cx('text-[12.5px] [overflow-wrap:anywhere]', statusOf(task) === 'canceled' && 'line-through')} dangerouslySetInnerHTML={{ __html: inlineMd(task.title) }} />
        <div className="mt-1 flex items-center gap-1.5 text-[10.5px] text-faint">
          <Dot color={areaColor(s, task.category)} />
          <span className="truncate">{parent ? parent.title.replace(/\*\*|`/g, '') : task.section.join(' › ') || cat.label}</span>
          {task.due && <span className={cx('ml-auto shrink-0', isOverdue(task) && !task.done && 'text-danger font-semibold')}>{shortDay(dueDay(task), new Date())}</span>}
        </div>
      </button>
      {open && (
        <Popover onClose={() => setOpen(false)} className="w-96">
          <TaskRow task={task} showSection />
        </Popover>
      )}
    </div>
  )
}
