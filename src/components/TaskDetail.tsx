import { useState } from 'react'
import { X } from 'lucide-react'
import type { Task } from '@shared/types'
import { useStore } from '@/store/app'
import { SubtaskInput, TaskRow } from './TaskRow'
import { Button, useEscape } from './ui'

/** Everything a list row leaves out, with the controls to change it. Beside the list; over it when the view is narrow. */
export function TaskDetail({ task }: { task: Task }) {
  const selectTask = useStore((s) => s.selectTask)
  const [adding, setAdding] = useState(false)
  useEscape(() => selectTask(null))
  return (
    <aside aria-label="Task details" className="w-[300px] shrink-0 overflow-y-auto border-l border-line bg-panel px-3 py-3 @max-3xl:absolute @max-3xl:inset-y-0 @max-3xl:right-0 @max-3xl:z-10 @max-3xl:shadow-pop">
      <div className="flex items-center justify-between mb-1">
        <h2 className="text-[11px] font-semibold uppercase tracking-wide text-muted">Task</h2>
        <Button kind="ghost" title="Close details (Esc)" onClick={() => selectTask(null)}>
          <X size={13} />
        </Button>
      </div>
      <TaskRow task={task} variant="detail" onAddSubtask={() => setAdding(true)} />
      {adding && <SubtaskInput parent={task} depth={0} onDone={() => setAdding(false)} />}
    </aside>
  )
}
