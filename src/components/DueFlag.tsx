import { areaColor } from '@/lib/areaColor'
import { useState } from 'react'
import { Flag } from 'lucide-react'
import { isOverdue } from '@shared/deadline'
import type { Task } from '@shared/types'
import { useStore } from '@/store/app'
import { cx, plainTitle } from '@/lib/util'
import { TaskRow } from './TaskRow'
import { Popover } from './ui'

/** A task's deadline on the calendar: click for the task, drag onto a time to block it. */
export function DueFlag({ task }: { task: Task }) {
  const state = useStore((s) => s.state)!
  const [open, setOpen] = useState(false)
  const late = isOverdue(task)
  const color = areaColor(state, task.category)
  return (
    <div className="min-w-0" onClick={(e) => e.stopPropagation()} onMouseDown={(e) => e.stopPropagation()}>
      <button
        draggable
        onDragStart={(e) => e.dataTransfer.setData('application/x-task', task.id)}
        onClick={() => setOpen(!open)}
        className={cx('w-full flex items-center gap-1 px-1.5 rounded text-[11px] text-left cursor-grab', late ? 'bg-danger-soft text-danger' : 'border border-dashed border-warn text-warn hover:bg-warn-soft')}
        title={`${plainTitle(task)}: ${late ? 'overdue' : 'due this day'}`}
      >
        <Flag size={10} className="shrink-0" style={late ? undefined : { color }} fill="currentColor" />
        <span className="truncate">{plainTitle(task)}</span>
      </button>
      {open && (
        <Popover onClose={() => setOpen(false)} className="w-96">
          <TaskRow task={task} showSection />
        </Popover>
      )}
    </div>
  )
}
