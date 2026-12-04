import { useState } from 'react'
import { cityOf, currentZone, MAX_ZONES, sameZone, type NamedZone } from '@shared/zones'
import { api } from '@/lib/api'
import { act, useStore } from '@/store/app'
import { Button } from '@/components/ui'
import { ZoneSelect } from '@/components/ZoneSelect'

/** The current zone, and the one-off conversion of times written before zones were stored. */
export function TimeZoneSettings() {
  const naive = useStore((s) => s.state!.vault.naiveTimes)
  const toast = useStore((s) => s.toast)
  const [zone, setZone] = useState(currentZone())
  const [until, setUntil] = useState('')
  const [after, setAfter] = useState(currentZone())
  const convert = async () => {
    const n = await act(api.convertTimes({ zone, until, after }))
    if (n !== undefined) toast(`${n} weekly file${n === 1 ? '' : 's'} now stored in UTC`)
  }
  const settings = useStore((s) => s.state!.settings)
  const zones = settings.zones ?? []
  const saveZones = (list: NamedZone[]) => void act(api.saveSettings({ zones: list }))
  const here = zones.find((z) => sameZone(z.zone, currentZone()))
  const others = zones.filter((z) => z !== here)
  const change = (target: NamedZone, patch: Partial<NamedZone>) => saveZones(zones.map((z) => (z === target ? { ...z, ...patch } : z)))
  const labelHere = (label: string) => (here ? change(here, { label }) : saveZones([{ zone: currentZone(), label }, ...zones]))
  // The first zone added brings this one into the list, so it keeps a column after a trip.
  const add = () => {
    const list = zones.length ? zones : [{ zone: currentZone(), label: '' }]
    const free = ['Europe/London', 'America/New_York', 'Asia/Tokyo', 'UTC'].find((c) => !list.some((z) => sameZone(z.zone, c)))!
    saveZones([...list, { zone: free, label: '' }])
  }
  const select = (value: string, onChange: (v: string) => void) => <ZoneSelect value={value} onChange={onChange} />
  return (
    <div className="text-[12.5px]">
      <div className="flex flex-wrap items-center gap-2">
        This computer: <b>{currentZone()}</b>
        {here || zones.length < MAX_ZONES ? <Label value={here?.label ?? ''} placeholder={cityOf(currentZone())} onSave={labelHere} /> : <span className="text-muted">(not one of your zones)</span>}
      </div>
      <div className="mt-3 text-muted">Also shown on Today and Week. A label stays with its zone: when this computer moves to one of them, the two swap places.</div>
      {others.map((z, i) => (
        <div key={`${i}-${z.zone}`} className="flex flex-wrap items-center gap-2 mt-2">
          {select(z.zone, (zone) => (zones.some((x) => x !== z && sameZone(x.zone, zone)) || sameZone(zone, currentZone()) ? toast('That zone is already shown.') : change(z, { zone })))}
          <Label value={z.label} placeholder={cityOf(z.zone)} onSave={(label) => change(z, { label })} />
          <Button kind="ghost" onClick={() => saveZones(zones.filter((x) => x !== z))}>
            Remove
          </Button>
        </div>
      ))}
      {zones.length < MAX_ZONES && (
        <Button className="mt-2" onClick={add}>
          Add a time zone
        </Button>
      )}
      <div className="flex flex-wrap items-center gap-2 mt-4">
        Deadlines without a zone end at midnight in
        <ZoneSelect value={settings.deadlineZone ?? ''} empty="wherever this computer is" onChange={(deadlineZone) => void act(api.saveSettings({ deadlineZone }))} />
      </div>
      <p className="text-muted mt-1">With a zone chosen here, each new deadline records the zone you are in (or the one you pick in its date menu) as `tz:` on the task line.</p>
      {naive ? (
        <div className="mt-3">
          <p className="text-warn mb-2">Some weekly files hold times without a zone. Say where they were written, once; until then they are read as this computer's zone.</p>
          <div className="flex flex-wrap items-center gap-2">
            Written in {select(zone, setZone)} up to and including
            <input type="date" value={until} onChange={(e) => setUntil(e.target.value)} className="h-7 rounded-md border border-line bg-panel text-[12px] px-1" />
            and in {select(after, setAfter)} afterwards.
            <Button kind="primary" disabled={!until} onClick={convert}>
              Convert
            </Button>
          </div>
          <p className="text-muted mt-2">The change is one commit in the vault's history when automatic commits are on.</p>
        </div>
      ) : (
        <div className="text-muted mt-1">Weekly files store UTC.</div>
      )}
    </div>
  )
}

/** A column label, saved when the field is left or Enter is pressed. */
function Label({ value, placeholder, onSave }: { value: string; placeholder: string; onSave: (v: string) => void }) {
  return (
    <input
      key={value}
      defaultValue={value}
      placeholder={`Label (${placeholder})`}
      maxLength={20}
      onBlur={(e) => e.target.value.trim() !== value && onSave(e.target.value.trim())}
      onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
      className="h-7 w-40 rounded-md border border-line bg-panel text-[12px] px-2"
    />
  )
}

