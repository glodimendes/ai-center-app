// Pure grouping behind the Tasks board (tests import this, so no JSX and no store).
import type { Priority, Task, TaskPatch, TaskStatus } from '@shared/types'

export type GroupBy = 'status' | 'priority' | 'area'

export const STATUSES: { key: TaskStatus; label: string }[] = [
  { key: 'todo', label: 'Not started' },
  { key: 'doing', label: 'In progress' },
  { key: 'done', label: 'Done' },
  { key: 'canceled', label: 'Canceled' }
]

const PRIORITIES: { key: Priority; label: string }[] = [
  { key: 'urgent', label: 'Urgent' },
  { key: 'high', label: 'High' },
  { key: 'medium', label: 'Medium' },
  { key: 'low', label: 'Low' }
]

export interface Column {
  key: string
  label: string
  tasks: Task[]
  color?: string
  /** Done or canceled tasks left out because done tasks are hidden. */
  hidden?: number
}

export const statusOf = (t: Task): TaskStatus => t.status ?? (t.done ? 'done' : 'todo')

const soonest = (a: Task, b: Task) => (a.due ?? '9999').localeCompare(b.due ?? '9999')

/** Without `showDone`, done and canceled tasks are left out; their status columns stay, to drop onto. Areas with no card are left out. */
export function groupTasks(tasks: Task[], by: GroupBy, areas: { key: string; label: string; color: string }[], showDone: boolean): Column[] {
  const open = showDone ? tasks : tasks.filter((t) => !t.done)
  const column = (key: string, label: string, list: Task[], color?: string): Column => {
    const shown = showDone ? list : list.filter((t) => !t.done)
    return { key, label, tasks: [...shown].sort(soonest), color, hidden: list.length - shown.length }
  }
  if (by === 'status') return STATUSES.map((s) => column(s.key, s.label, tasks.filter((t) => statusOf(t) === s.key)))
  if (by === 'priority') return PRIORITIES.map((p) => column(p.key, p.label, open.filter((t) => t.priority === p.key)))
  return areas.map((a) => column(a.key, a.label, open.filter((t) => t.category === a.key), a.color)).filter((c) => c.tasks.length)
}

/** What dropping a card on a column changes. Areas follow the todo file's headings, so they take no drops. */
export function dropPatch(by: GroupBy, column: string): TaskPatch | null {
  if (by === 'status') return { status: column as TaskStatus }
  return by === 'priority' ? { priority: column as Priority } : null
}
