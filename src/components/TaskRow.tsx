import { areaColor } from '@/lib/areaColor'
import { dueDay, dueEndMs, dueText, endClock, isOverdue } from '@shared/deadline'
import { currentZone } from '@shared/zones'
import { ZoneSelect } from '@/components/ZoneSelect'
import { Fragment, useEffect, useState } from 'react'
import { STATUSES, statusOf } from '@/lib/taskGroups'
import { ArrowDown, ArrowUp, Calendar, Check, CircleDashed, IndentDecrease, IndentIncrease, ListPlus, Clock, Flag, GripVertical, MoveHorizontal, Repeat, Trash2, Zap } from 'lucide-react'
import type { Priority, Task } from '@shared/types'
import { fmtDuration, isoDate, isoWeek } from '@shared/time'
import { api } from '@/lib/api'
import { act, useStore } from '@/store/app'
import { categoryOf, cx, inlineMd, parseMinutes, relDay } from '@/lib/util'
import { Dot, MoonZzz, Popover } from './ui'
import { parseTokens, shortDay, timingWords } from '@shared/tokens'
import { rowMeta } from '@/lib/taskMeta'
import { RepeatPicker } from './RepeatPicker'
import { describeRepeat } from '@shared/repeat'

const PRI_STYLE: Record<Priority, string> = { urgent: 'text-danger', high: 'text-warn', medium: 'text-faint', low: 'text-faint' }
// The flag cycles upward and wraps: low → medium → high → urgent → low.
const PRI_NEXT: Record<Priority, Priority> = { low: 'medium', medium: 'high', high: 'urgent', urgent: 'low' }

export function TaskRow({
  task,
  depth = 0,
  draggable,
  showSection,
  onAddSubtask,
  skipRepeats,
  onReorder,
  variant,
  selected,
  onSelect
}: {
  task: Task
  depth?: number
  draggable?: boolean
  showSection?: boolean
  onAddSubtask?: () => void
  skipRepeats?: boolean
  /** Dropping another task on this row, above or below its midline. */
  onReorder?: (draggedId: string, position: 'before' | 'after') => void
  /** `line`: title and one piece of metadata (the Tasks list). `detail`: every control, labelled (its side pane). Else the compact row. */
  variant?: 'line' | 'detail'
  selected?: boolean
  onSelect?: () => void
}) {
  const state = useStore((s) => s.state)!
  const [editing, setEditing] = useState(false)
  const [title, setTitle] = useState(task.title)
  const [pop, setPop] = useState<'status' | 'est' | 'due' | 'repeat' | 'postpone' | null>(null)
  const status = statusOf(task)
  const [est, setEst] = useState('')
  const [dropPos, setDropPos] = useState<'before' | 'after' | null>(null)
  const cat = categoryOf(state, task.category)
  const finish = state.plan.taskFinish[task.id]
  const firstBlock = state.plan.blocks.find((b) => b.chunks.some((c) => c.taskId === task.id) && new Date(b.end) > new Date())
  const atRisk = state.plan.warnings.some((w) => w.taskId === task.id && w.kind === 'deadline')
  const late = Boolean(finish && task.due && new Date(finish).getTime() > dueEndMs(task))
  const habitDone = task.perWeek ? (state.vault.weeks[isoWeek(new Date())]?.log ?? []).filter((l) => l.status !== 'skipped' && (l.taskIds ?? []).includes(task.id)).length : 0
  const habitMet = Boolean(task.perWeek && habitDone >= task.perWeek)
  const overdue = isOverdue(task)
  // Chosen in the date popover; it goes with the next date picked there.
  const [zone, setZone] = useState<string>()
  const pickDue = (due: string) => patch(zone ? { due, dueZone: zone } : { due })
  // Lists with the section line (Today, Alerts) are narrow: the title gets the room, metadata shrinks.
  const compact = Boolean(showSection)
  const overdueDays = overdue ? Math.round((new Date(isoDate(new Date()) + 'T00:00:00').getTime() - new Date(dueDay(task) + 'T00:00:00').getTime()) / 86_400_000) : 0
  const postponed = !task.done && task.postponed && task.postponed > isoDate(new Date()) ? task.postponed : null

  const patch = (p: Parameters<typeof api.patchTask>[1]) => act(api.patchTask(task.id, p))
  // Timing written on this line; an inherited one (from the parent) is shown but not cycled away.
  const ownTiming = task.timingFromParent ? undefined : task.timing
  // Shown at once and cycled from here, so quick clicks step through levels before the vault write comes back.
  const [pri, setPri] = useState(task.priority)
  useEffect(() => setPri(task.priority), [task.priority])

  // Nesting lives in the Tasks tree (onAddSubtask is only passed there).
  // Nesting needs a task above at the same level (same parent, same section); the first one has none.
  const canNest = state.vault.tasks.some((t) => t.parentId === task.parentId && t.line < task.line && t.section.join('>') === task.section.join('>'))
  const nest = (dir: 'in' | 'out') => act(api.indentTask(task.id, dir), dir === 'in' ? 'Now a subtask of the task above' : 'Moved out one level')

  // Today works on the day in view, so there the trash drops this occurrence of a repeating task
  // and leaves the series; the Tasks view edits the task itself and still deletes the whole line.
  const skipsOccurrence = Boolean(skipRepeats && task.repeat && !task.done)
  const skipOne = async () => {
    const prev = task.due ?? null
    const next = await act(api.skipOccurrence(task.id))
    if (!next) return
    useStore.getState().toast(`Skipped to ${relDay(next)}; the repeat stays`, 'info', {
      label: 'Undo',
      run: () => void act(api.patchTask(task.id, { due: prev }), 'Occurrence back')
    })
  }

  const saveTitle = () => {
    setEditing(false)
    if (title.trim() && title.trim() !== task.title) {
      const { taskId, noteRename } = useStore.getState()
      const next = parseTokens(title.trim(), new Date()).title
      // Only tokens changed: the id stays, so there is nothing to follow.
      const record = taskId === task.id && next !== task.title ? { id: task.id, file: task.file, line: task.line, title: next } : null
      if (record) noteRename(record)
      // A rename that failed is not followed; a later rename's record stays.
      void act(api.patchTask(task.id, { title: title.trim() }).catch((err) => {
        if (record && useStore.getState().renamed === record) noteRename(null)
        throw err
      }))
    } else setTitle(task.title)
  }

  // In the detail pane every control shows, with its value in words; in a row the unset ones wait for hover or
  // keyboard focus, and stay while a menu is open (it takes focus out of the row and is placed by its button).
  const full = variant === 'detail'
  const unset = full ? 'text-ink' : cx('text-faint', pop ? 'flex' : 'hidden group-hover:flex group-focus-within:flex')
  const action = full ? 'flex items-center gap-1.5 h-7 px-2 rounded-md text-[12px] hover:bg-hover' : cx('hit h-5 px-1 rounded', pop ? 'block' : 'hidden group-hover:block group-focus-within:block')

  const check = (
    <button
      onClick={() => (task.done ? patch({ done: false }) : act(api.completeTask(task.id), task.perWeek ? `Session logged (${habitDone + 1}/${task.perWeek} this week)` : undefined))}
      className={cx('hit w-4 h-4 rounded-full border grid place-items-center shrink-0 transition-colors', task.done ? 'bg-accent-btn border-accent-btn text-white' : 'hover:border-accent')}
      style={{ borderColor: task.done ? undefined : areaColor(state, task.category) }}
      title={task.done ? 'Reopen' : task.perWeek ? 'Log a session (the habit stays open)' : 'Complete'}
    >
      {task.done && <Check size={10} strokeWidth={3} />}
    </button>
  )

  const name = (
    <div className="flex-1 min-w-0">
      {editing ? (
        <input
          autoFocus
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onBlur={saveTitle}
          onKeyDown={(e) => {
            if (e.key === 'Enter') saveTitle()
            if (e.key === 'Tab' && onAddSubtask) {
              e.preventDefault()
              saveTitle()
              if (e.shiftKey ? task.parentId : canNest) void nest(e.shiftKey ? 'out' : 'in')
            }
            if (e.key === 'Escape') {
              e.stopPropagation()
              setTitle(task.title)
              setEditing(false)
            }
          }}
          className="w-full bg-transparent outline-none border-b border-accent text-[13px]"
        />
      ) : (
        <div
          onDoubleClick={() => setEditing(true)}
          onClick={onSelect}
          onKeyDown={(e) => {
            if (!onSelect || (e.key !== 'Enter' && e.key !== ' ')) return
            e.preventDefault()
            onSelect()
          }}
          role={onSelect ? 'button' : undefined}
          tabIndex={onSelect ? 0 : undefined}
          aria-pressed={onSelect ? Boolean(selected) : undefined}
          className={cx('text-[13px] overflow-hidden min-w-0', onSelect && 'cursor-default', full ? 'break-words font-semibold' : compact ? 'line-clamp-2 break-words leading-snug' : 'truncate', task.done && 'line-through text-muted')}
          title={compact ? task.title.replace(/\*\*|`/g, '') : undefined}
          dangerouslySetInnerHTML={{ __html: inlineMd(task.title) }}
        />
      )}
      {showSection && (
        <div className="text-[10.5px] text-faint truncate">
          {!task.done && firstBlock && <span className="text-muted">{relDay(firstBlock.start.slice(0, 10))} {firstBlock.start.slice(11, 16)} · </span>}
          {task.section.join(' › ')}
        </div>
      )}
    </div>
  )

  const planned = !showSection && !task.done && firstBlock && (
      <span
        className={cx('text-[10.5px] whitespace-nowrap', late ? 'text-warn' : 'text-muted')}
        title={finish ? `Starts ${firstBlock.start.replace('T', ' ').slice(0, 16)}, done by ${finish.replace('T', ' ').slice(0, 16)}${late ? `, after its deadline (${task.due})` : ''}` : undefined}
      >
        {relDay(firstBlock.start.slice(0, 10))} {firstBlock.start.slice(11, 16)}
        {finish && finish.slice(0, 10) !== firstBlock.start.slice(0, 10) && ` → ${relDay(finish.slice(0, 10))}`}
      </span>
  )

  const statusControl = (
    <div className="relative">
      <button
        onClick={() => setPop(pop === 'status' ? null : 'status')}
        className={cx('flex items-center gap-1 px-1.5 h-5 rounded text-[11px] whitespace-nowrap', status === 'doing' ? 'text-accent' : status === 'canceled' ? 'text-muted' : unset)}
        title={`Status: ${STATUSES.find((x) => x.key === status)!.label}`}
      >
        <CircleDashed size={11} />
        {(full || ((status === 'doing' || status === 'canceled') && !compact)) && STATUSES.find((x) => x.key === status)!.label}
      </button>
      {pop === 'status' && (
        <Popover onClose={() => setPop(null)} align="right" className="w-40">
          {STATUSES.map((x) => (
            <button key={x.key} onClick={() => (x.key !== status && patch({ status: x.key }), setPop(null))} className={cx('w-full flex items-center gap-2 px-2 py-1 rounded text-[12px] text-left hover:bg-sunken', x.key === status && 'font-semibold text-accent')}>
              {x.label}
            </button>
          ))}
        </Popover>
      )}
    </div>
  )

  const estimateControl = (
    <div className="relative">
      <button
        onClick={() => {
          setEst(task.estimateMin ? String(task.estimateMin) : '')
          setPop(pop === 'est' ? null : 'est')
        }}
        className={cx('flex items-center gap-1 px-1.5 h-5 rounded text-[11px]', task.estimateMin && !compact ? (full ? 'text-ink' : 'text-muted') : unset)}
        title="Estimate"
      >
        <Clock size={11} />
        {task.estimateMin ? fmtDuration(task.estimateMin) : fmtDuration(cat.defaultEstimateMinutes)}
        {full && !task.estimateMin && ' (area default)'}
      </button>
      {pop === 'est' && (
        <Popover onClose={() => setPop(null)} align="right" className="w-56">
          <div className="text-[11px] text-muted mb-1.5">Estimate (remaining)</div>
          <div className="grid grid-cols-4 gap-1 mb-2">
            {[15, 30, 45, 60, 90, 120, 180, 240].map((m) => (
              <button key={m} onClick={() => (patch({ estimateMin: m }), setPop(null))} className={cx('h-7 rounded text-[11px] border border-line hover:bg-sunken', task.estimateMin === m && 'bg-accent-soft border-accent')}>
                {fmtDuration(m)}
              </button>
            ))}
          </div>
          <input
            autoFocus
            value={est}
            onChange={(e) => setEst(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== 'Enter') return
              const m = parseMinutes(est)
              void patch({ estimateMin: m })
              setPop(null)
            }}
            placeholder="Custom, e.g. 1h20"
            className="w-full px-2 h-7 rounded border border-line bg-bg text-[12px]"
          />
        </Popover>
      )}
    </div>
  )

  const dueControl = (
    <div className="relative">
      {compact && task.due ? (
        <button
          onClick={() => setPop(pop === 'due' ? null : 'due')}
          className={cx('h-5 px-0.5 text-[10.5px] whitespace-nowrap', overdue && !task.done ? 'text-danger font-semibold' : atRisk ? 'text-warn' : 'text-faint')}
          title={`${overdue ? `Overdue since ${dueText(task)}` : `Due ${dueText(task)}${atRisk ? ' (at risk: the plan finishes after it)' : ''}`}${task.dueFromParent ? ', from the parent task' : ''}`}
        >
          {overdue && !task.done ? (overdueDays ? `${overdueDays}d` : 'late') : relDay(dueDay(task))}
        </button>
      ) : (
        <button
          onClick={() => setPop(pop === 'due' ? null : 'due')}
          className={cx(
            'flex items-center gap-1 px-1.5 h-5 rounded text-[11px] whitespace-nowrap',
            task.due ? (overdue && !task.done ? 'text-danger' : atRisk ? 'text-warn' : full ? 'text-ink' : 'text-muted') : unset
          )}
          title={`${atRisk ? 'At risk: the plan finishes after this deadline' : 'Deadline'}${task.dueEnd ? ` ${dueText(task)}` : ''}${task.dueFromParent ? ' (from the parent task; pick a date to give this one its own)' : ''}`}
        >
          <Calendar size={11} className={task.dueFromParent ? 'opacity-50' : undefined} />
          {task.due
            ? `${full ? shortDay(dueDay(task), new Date()) : relDay(dueDay(task))} ${endClock(task)}${full && task.dueFromParent ? ' (from the parent)' : ''}`.trim()
            : full ? 'No deadline' : 'Due'}
        </button>
      )}
      {pop === 'due' && (
        <Popover onClose={() => setPop(null)} align="right" className="w-52">
          <input
            type="date"
            autoFocus
            defaultValue={task.due}
            onChange={(e) => e.target.value && (pickDue(e.target.value), setPop(null))}
            className="w-full px-2 h-7 rounded border border-line bg-bg text-[12px]"
          />
          {(state.settings.deadlineZone || task.dueZone) && (
            <label className="block mt-2 text-[11px] text-faint">
              Ends at midnight in
              <ZoneSelect
                className="w-full mt-0.5"
                value={zone ?? task.dueZone ?? (task.due && !task.dueFromParent ? (state.settings.deadlineZone ?? currentZone()) : currentZone())}
                onChange={(v) => {
                  setZone(v)
                  if (task.due && !task.dueFromParent) void patch({ dueZone: v })
                }}
              />
            </label>
          )}
          <div className="flex gap-1 mt-2">
            {[0, 1, 7].map((d) => {
              const date = new Date()
              date.setDate(date.getDate() + d)
              const iso = isoDate(date)
              return (
                <button key={d} onClick={() => (pickDue(iso), setPop(null))} className="flex-1 h-7 rounded border border-line text-[11px] hover:bg-sunken">
                  {d === 0 ? 'Today' : d === 1 ? 'Tomorrow' : '+1 week'}
                </button>
              )
            })}
          </div>
          {task.due && !task.dueFromParent && (
            <button onClick={() => (patch({ due: null }), setPop(null))} className="w-full mt-1 h-7 rounded text-[11px] text-danger hover:bg-danger/10">
              Remove deadline
            </button>
          )}
        </Popover>
      )}
    </div>
  )

  const postponeControl = (
    <div className="relative">
      <button
        onClick={() => setPop(pop === 'postpone' ? null : 'postpone')}
        className={cx('flex items-center gap-1 px-1.5 h-5 rounded text-[11px] whitespace-nowrap', postponed ? 'text-accent' : unset)}
        title={postponed ? `Postponed: not planned before ${postponed}` : 'Postpone: not planned before a date'}
      >
        <MoonZzz size={11} />
        {full ? (postponed ? shortDay(postponed, new Date()) : 'Not postponed') : postponed && !compact && relDay(postponed)}
      </button>
      {pop === 'postpone' && (
        <Popover onClose={() => setPop(null)} align="right" className="w-52">
          <div className="text-[11px] text-muted mb-1.5">Postpone until</div>
          <div className="grid grid-cols-2 gap-1 mb-2">
            {postponeChoices().map(([label, days]) => (
              <button key={label} onClick={() => (patch({ postponed: inDays(days) }), setPop(null))} className="h-7 rounded border border-line text-[11px] hover:bg-sunken">
                {label}
              </button>
            ))}
          </div>
          <input
            type="date"
            min={inDays(1)}
            defaultValue={task.postponed}
            onChange={(e) => e.target.value && (patch({ postponed: e.target.value }), setPop(null))}
            className="w-full px-2 h-7 rounded border border-line bg-bg text-[12px]"
          />
          {task.postponed && (
            <button onClick={() => (patch({ postponed: null }), setPop(null))} className="w-full mt-1 h-7 rounded text-[11px] text-danger hover:bg-danger/10">
              Stop postponing
            </button>
          )}
          <p className="text-[10.5px] text-faint mt-1.5">It isn't planned before that date; from then on it's ranked as usual.</p>
        </Popover>
      )}
    </div>
  )

  const repeatControl = (
    <div className="relative">
      <button
        onClick={() => setPop(pop === 'repeat' ? null : 'repeat')}
        className={cx('flex items-center gap-1 px-1.5 h-5 rounded text-[11px] whitespace-nowrap', task.repeat || task.perWeek ? (full ? 'text-ink' : 'text-muted') : unset, habitMet && 'text-ok')}
        title={task.perWeek ? `Habit: ${habitDone} of ${task.perWeek} sessions this week` : task.repeat ? describeRepeat(task.repeat) : 'Repeat'}
      >
        <Repeat size={11} />
        {full ? (
          <span>{task.perWeek ? `${habitDone}/${task.perWeek} this week` : task.repeat ? describeRepeat(task.repeat) : 'Does not repeat'}</span>
        ) : task.perWeek ? (
          <span>
            {habitDone}/{task.perWeek}
          </span>
        ) : (
          task.repeat && !compact && <span className="max-w-20 truncate">{describeRepeat(task.repeat).replace(/^Every /, '')}</span>
        )}
      </button>
      {pop === 'repeat' && (
        <Popover onClose={() => setPop(null)} align="right" className="w-60">
          <RepeatPicker
            value={task.repeat}
            onPick={(rule) => (patch(task.perWeek ? { repeat: rule, perWeek: null } : { repeat: rule }), setPop(null))}
            perWeek={task.perWeek}
            onHabit={(times) => (patch(times ? { perWeek: times, repeat: null } : { perWeek: null }), setPop(null))}
          />
        </Popover>
      )}
    </div>
  )

  const priorityControl = (
    <button
      onClick={() => (setPri(PRI_NEXT[pri]), patch({ priority: PRI_NEXT[pri] }))}
      className={cx('h-5 px-1 rounded flex items-center gap-0.5 capitalize', full ? 'text-[11px]' : 'text-[10.5px]', full && (pri === 'medium' || pri === 'low') ? 'text-ink' : pri === 'medium' ? unset : PRI_STYLE[pri])}
      title={`Priority: ${pri} (click for ${PRI_NEXT[pri]})`}
    >
      {pri === 'low' ? <ArrowDown size={11} /> : pri === 'high' ? <ArrowUp size={11} /> : <Flag size={11} fill={pri === 'urgent' ? 'currentColor' : 'none'} />}
      {(full || (pri !== 'medium' && !compact)) && pri}
    </button>
  )

  const timingControl = (
    <button
      onClick={() => patch({ timing: ownTiming === undefined ? (task.timing === 'spread' ? 'asap' : 'spread') : ownTiming === 'spread' ? 'asap' : null })}
      className={cx('h-5 px-1 rounded flex items-center gap-0.5', full ? 'text-[11px]' : 'text-[10.5px]', ownTiming ? 'text-accent font-medium' : task.timing ? 'text-accent/70' : unset)}
      title={
        task.timingFromParent
          ? `${task.timing === 'spread' ? 'Spread' : 'As soon as possible'}, from the parent task (click: ${task.timing === 'spread' ? 'as soon as possible' : 'spread'} for this one)`
          : task.timing === 'spread'
          ? 'Spread evenly until the deadline (click: as soon as possible)'
          : task.timing === 'asap'
            ? 'As soon as possible (click: back to the area default)'
            : `Timing: area default (${cat.timing === 'spread' ? 'spread' : 'as soon as possible'}). Click to spread this task.`
      }
    >
      {task.timing === 'asap' ? <Zap size={11} /> : <MoveHorizontal size={11} />}
      {full ? (task.timing ? timingWords(task.timing) : 'Area default') : task.timing === 'spread' ? 'spread' : task.timing === 'asap' ? 'asap' : ''}
    </button>
  )

  const actions = (
    <>
    {onAddSubtask && !task.done && (
    <>
        <button onClick={onAddSubtask} className={cx(action, full ? 'text-ink' : 'text-faint hover:text-ink')} title="Add subtask">
          <ListPlus size={12} />{full && 'Add subtask'}
        </button>
        {canNest && <button onClick={() => nest('in')} className={cx(action, full ? 'text-ink' : 'text-faint hover:text-ink')} title="Make it a subtask of the task above (Tab while editing)">
          <IndentIncrease size={12} />{full && 'Indent'}
        </button>}
        {task.parentId && (
          <button onClick={() => nest('out')} className={cx(action, full ? 'text-ink' : 'text-faint hover:text-ink')} title="Move out one level (⇧Tab while editing)">
            <IndentDecrease size={12} />{full && 'Outdent'}
          </button>
        )}
    </>
    )}

    <button
      onClick={() => (skipsOccurrence ? void skipOne() : act(api.deleteTask(task.id), 'Task deleted (recoverable from git)'))}
      className={cx(action, full ? 'text-danger' : 'text-faint hover:text-danger')}
      title={skipsOccurrence ? `Skip this one (${describeRepeat(task.repeat!).toLowerCase()} — the series stays)` : 'Delete'}
    >
      <Trash2 size={11} />{full && 'Delete'}
    </button>
    </>
  )

  const drag = {
    draggable: draggable && !task.done && !editing,
    onDragStart: (e: React.DragEvent) => {
      e.dataTransfer.setData('application/x-task', task.id)
      e.dataTransfer.effectAllowed = 'move'
    },
    onDragOver: (e: React.DragEvent) => {
      if (!onReorder || !e.dataTransfer.types.includes('application/x-task')) return
      e.preventDefault()
      const rect = e.currentTarget.getBoundingClientRect()
      setDropPos(e.clientY < rect.top + rect.height / 2 ? 'before' : 'after')
    },
    onDragLeave: () => setDropPos(null),
    onDrop: (e: React.DragEvent) => {
      if (!onReorder) return
      const draggedId = e.dataTransfer.getData('application/x-task')
      setDropPos(null)
      if (!draggedId || draggedId === task.id) return
      onReorder(draggedId, dropPos ?? 'after')
    }
  }

  if (full) {
    const rows: [string, React.ReactNode][] = [
      ['Heading', <span className="px-1.5 break-words">{task.section.join(' › ')}</span>],
      ['Area', <span className="flex items-center gap-1.5 px-1.5"><Dot color={areaColor(state, task.category)} />{cat.label}</span>],
      ['Status', statusControl],
      ['Due', dueControl],
      ['Estimate', estimateControl],
      ['Priority', priorityControl],
      ['Timing', timingControl],
      ['Repeat', repeatControl],
      ['Not before', postponeControl],
      ['Planned', firstBlock && !task.done ? (
        <button
          className={cx('px-1.5 text-left hover:underline', late && 'text-warn')}
          title="Show in the calendar"
          onClick={() => {
            useStore.getState().openCalendar(firstBlock.start.slice(0, 10), 'day')
            useStore.getState().selectBlock(firstBlock.id)
          }}
        >
          {shortDay(firstBlock.start.slice(0, 10), new Date())} {firstBlock.start.slice(11, 16)}
          {finish && finish.slice(0, 10) !== firstBlock.start.slice(0, 10) && ` → ${shortDay(finish.slice(0, 10), new Date())}`}
        </button>
      ) : <span className="px-1.5 text-muted">Not planned</span>]
    ]
    return (
      <div>
        <div className="flex items-start gap-2 pb-2">
          <span className="pt-0.5">{check}</span>
          {name}
        </div>
        <p className="text-[11px] text-faint mb-2">Double-click the title to rename it.</p>
        <dl className="grid grid-cols-[76px_1fr] items-center gap-y-1.5 text-[12px]">
          {rows.map(([label, value]) => (
            <Fragment key={label}>
              <dt className="text-muted">{label}</dt>
              <dd className="min-w-0 flex">{value}</dd>
            </Fragment>
          ))}
        </dl>
        <div className="mt-3 pt-2 border-t border-line flex flex-wrap gap-1">{actions}</div>
      </div>
    )
  }

  const meta = variant === 'line' ? rowMeta(task, new Date(), { plannedStart: firstBlock?.start, atRisk, habitDone }) : undefined
  return (
    <div
      className={cx(
        'group flex items-center gap-2 py-1.5 pr-2 rounded-md hover:bg-hover',
        // the row being edited, with a menu open or shown in the pane is the selected one
        (editing || pop || selected) && 'bg-accent-soft hover:bg-accent-soft',
        dropPos === 'before' && 'border-t-2 border-accent',
        dropPos === 'after' && 'border-b-2 border-accent'
      )}
      style={{ paddingLeft: 8 + depth * 22 }}
      {...drag}
      onClick={variant === 'line' ? (e) => !(e.target as Element).closest('button, input, [role="button"]') && onSelect?.() : undefined}
    >
      {draggable && <GripVertical size={12} className="text-faint opacity-0 group-hover:opacity-100 -ml-1 shrink-0 cursor-grab" />}
      {check}
      {name}
      {variant === 'line' ? (
        meta && <span className={cx('shrink-0 whitespace-nowrap text-[11.5px]', meta.tone === 'danger' ? 'text-danger' : meta.tone === 'warn' ? 'text-warn' : 'text-muted')}>{meta.text}</span>
      ) : (
        <>
          {planned}
          {statusControl}
          {estimateControl}
          {dueControl}
          {postponeControl}
          {repeatControl}
          {priorityControl}
          {timingControl}
          {actions}
        </>
      )}
    </div>
  )
}

/** A task and its subtasks as list lines. Pass `reorderable` to let the user drag a task onto a sibling to reorder it. */
export function TaskTree({ task, depth = 0, showDone, reorderable }: { task: Task; depth?: number; showDone: boolean; reorderable?: boolean }) {
  const tasks = useStore((s) => s.state!.vault.tasks)
  const selected = useStore((s) => s.taskId === task.id)
  const selectTask = useStore((s) => s.selectTask)
  const children = task.childIds.map((id) => tasks.find((t) => t.id === id)).filter((t): t is Task => Boolean(t) && (showDone || !t!.done))
  const onReorder = reorderable
    ? (draggedId: string, position: 'before' | 'after') => void act(api.reorderTask(draggedId, task.id, position))
    : undefined
  return (
    <>
      {/* `onAddSubtask` also turns on Tab nesting while renaming; the button itself is in the pane. */}
      <TaskRow task={task} depth={depth} variant="line" selected={selected} onSelect={() => selectTask(task.id, task.line)} draggable={reorderable} onAddSubtask={() => selectTask(task.id, task.line)} onReorder={onReorder} />
      {children.map((c) => (
        <TaskTree key={c.id} task={c} depth={depth + 1} showDone={showDone} reorderable={reorderable} />
      ))}
    </>
  )
}

/** Inline "new subtask" line, written as-is (tokens like ~1h work) at the end of the parent's subtasks. */
export function SubtaskInput({ parent, depth, onDone }: { parent: Task; depth: number; onDone: () => void }) {
  const [text, setText] = useState('')
  const submit = async () => {
    if (!text.trim()) return onDone()
    await act(api.addSubtask(parent.id, text.trim()))
    setText('')
  }
  return (
    <div className="flex items-center gap-2 py-1 pr-2 rounded-md bg-sunken/70" style={{ paddingLeft: 8 + depth * 22 }}>
      <ListPlus size={13} className="text-faint shrink-0" />
      <input
        autoFocus
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => !text.trim() && onDone()}
        onKeyDown={(e) => {
          if (e.key === 'Enter') void submit()
          if (e.key === 'Escape') onDone()
        }}
        placeholder={`Subtask of “${parent.title}” (Enter adds another, Esc closes)`}
        className="flex-1 bg-transparent outline-none text-[13px] placeholder:text-faint"
      />
    </div>
  )
}

export const inDays = (n: number) => {
  const d = new Date()
  d.setDate(d.getDate() + n)
  return isoDate(d)
}
/** Next Monday counts from today (Monday → the following one). */
const toMonday = () => ((8 - new Date().getDay()) % 7) || 7
export const postponeChoices = (): [string, number][] => [
  ['Tomorrow', 1],
  ['In 2 days', 2],
  ['Next Monday', toMonday()],
  ['In 1 week', 7],
  ['In 2 weeks', 14],
  ['In 1 month', 30]
]
