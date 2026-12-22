import { useEffect, useState } from 'react'
import { Trash2, X } from 'lucide-react'
import { addDays, isoDate } from '@shared/time'
import { cleanupKey, type CleanupArea, type CleanupPreview } from '@shared/cleanup'
import { api } from '@/lib/api'
import { act, useStore } from '@/store/app'
import { Button, Modal } from './ui'
import { useOpenSettings } from './SetupPanel'

const AREAS: [CleanupArea, string][] = [
  ['briefs', 'Daily briefs'],
  ['results', 'Results you have dealt with'],
  ['data', "The app's usage log"]
]
const kb = (n: number) => (n < 1024 ? `${n} B` : `${Math.round(n / 1024)} kB`)

/** Clean up now: every file that is past its retention, listed, then deleted on a click and brought back with Undo. */
export function CleanupDialog({ onClose }: { onClose: () => void }) {
  const [preview, setPreview] = useState<CleanupPreview | null>(null)
  const [done, setDone] = useState<number | null>(null)
  const load = () => void api.cleanupPreview().then(setPreview)
  useEffect(load, [])

  const run = async () => {
    const n = await act(api.cleanupRun(preview!.files.map(cleanupKey)))
    if (n === undefined) return
    setDone(n)
    load()
  }
  const undo = async () => {
    const n = await act(api.cleanupUndo(), 'Files brought back')
    if (n !== undefined) setDone(null)
    load()
  }

  const files = preview?.files ?? []
  return (
    <Modal title="Clean up" onClose={onClose} width="max-w-2xl">
      <div className="p-6">
        <div className="flex items-center gap-2 mb-1">
          <h2 className="text-[16px] font-semibold flex-1">Clean up</h2>
          <Button kind="ghost" onClick={onClose} title="Close">
            <X size={14} />
          </Button>
        </div>
        {done !== null ? (
          <p className="text-[13px] mb-3">Deleted {done} file{done === 1 ? '' : 's'}. Undo brings them back until you quit the app; the vault's git history keeps the vault ones anyway.</p>
        ) : preview?.undoable ? (
          <p className="text-[13px] mb-3">The last clean up deleted {preview.undoable} file{preview.undoable === 1 ? '' : 's'} and can still be undone.</p>
        ) : null}
        {preview && !files.length && done === null && <p className="text-[13px] text-muted">Nothing is older than its limit.</p>}
        {files.length > 0 && (
          <>
            <p className="text-[13px] text-muted mb-3">These {files.length} files are older than the limits in Settings → General and will be deleted. Nothing else is touched.</p>
            <div className="max-h-[50vh] overflow-y-auto rounded-lg border border-line divide-y divide-line">
              {AREAS.map(([area, label]) => {
                const list = files.filter((f) => f.area === area)
                return (
                  list.length > 0 && (
                    <div key={area} className="px-3 py-2">
                      <div className="text-[12px] font-medium mb-1">{label} ({list.length})</div>
                      {list.map((f) => (
                        <div key={cleanupKey(f)} className="flex gap-2 text-[12px] text-muted">
                          <code className="flex-1 min-w-0 truncate">{f.path}</code>
                          <span>{f.day}</span>
                          <span className="w-14 text-right">{kb(f.bytes)}</span>
                        </div>
                      ))}
                    </div>
                  )
                )
              })}
            </div>
          </>
        )}
        <div className="flex gap-2 mt-4 justify-end">
          {(preview?.undoable ?? 0) > 0 && (
            <Button kind="ghost" onClick={undo}>
              Undo
            </Button>
          )}
          {files.length > 0 && (
            <Button onClick={run}>
              <Trash2 size={13} /> Delete {files.length} file{files.length === 1 ? '' : 's'}
            </Button>
          )}
          <Button kind="ghost" onClick={onClose}>
            Close
          </Button>
        </div>
      </div>
    </Modal>
  )
}

/** Home: a prompt when files are past their limit. Never deletes; "Later" hides it for a week. */
export function CleanupNotice() {
  const remindAfter = useStore((st) => st.state!.settings.cleanupRemindAfter)
  const openSettings = useOpenSettings()
  const [count, setCount] = useState(0)
  const [open, setOpen] = useState(false)
  const today = isoDate(new Date())
  const due = !remindAfter || remindAfter <= today
  useEffect(() => {
    if (due) void api.cleanupPreview().then((p) => setCount(p.files.length))
  }, [due, open])
  if (!due || !count) return open ? <CleanupDialog onClose={() => setOpen(false)} /> : null
  return (
    <>
      <div className="rounded-lg bg-accent-soft px-4 py-2.5 text-[12.5px] flex items-center gap-2 flex-wrap">
        <Trash2 size={14} className="text-accent shrink-0" />
        <span className="flex-1 min-w-0">
          <span className="font-medium">Clean up:</span> {count} old file{count === 1 ? '' : 's'} (briefs, results, usage log) can go.
        </span>
        <Button onClick={() => setOpen(true)}>Review</Button>
        <Button kind="ghost" onClick={() => openSettings('general')}>
          Limits
        </Button>
        <Button kind="ghost" onClick={() => act(api.saveSettings({ cleanupRemindAfter: isoDate(addDays(new Date(), 7)) }))} title="Remind me in a week">
          Later
        </Button>
      </div>
      {open && <CleanupDialog onClose={() => setOpen(false)} />}
    </>
  )
}
