import { cx } from '@/lib/util'

const ZONES = Intl.supportedValuesOf('timeZone')

export function ZoneSelect({ value, onChange, empty, className }: { value: string; onChange: (v: string) => void; empty?: string; className?: string }) {
  // The system's list uses some old names (Asia/Calcutta): a saved zone missing from it must still show as itself.
  const list = !value || ZONES.includes(value) ? ZONES : [value, ...ZONES]
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} className={cx('h-7 rounded-md border border-line bg-panel text-[12px] px-1', className)}>
      {empty && <option value="">{empty}</option>}
      {list.map((z) => (
        <option key={z}>{z}</option>
      ))}
    </select>
  )
}
