import { useEffect, useRef, useState } from 'react'
import { useApp } from '../store'
import { geocode, reverse, type LL, type Place } from '../lib/geo'
import { SpotMap } from '../RunMap'
import { Icon, Press, StatusBar } from '../ui'

/** a search box for an address or a place; results appear under it as you type */
export function PlaceSearch({ value, onPick, near, placeholder, extra = [] }: { value: string; onPick: (p: Place) => void; near?: LL | null; placeholder: string; extra?: Place[] }) {
  const [q, setQ] = useState(value)
  const [hits, setHits] = useState<Place[] | null>(null)
  const [busy, setBusy] = useState(false)
  const typed = useRef(false)
  useEffect(() => { if (!typed.current) setQ(value) }, [value])
  useEffect(() => {
    if (!typed.current) return
    const text = q.trim()
    if (text.length < 3) { setHits(null); return }
    setBusy(true)
    let stale = false
    const t = setTimeout(async () => {
      const r = await geocode(text, near ?? undefined)
      if (!stale) { setHits(r); setBusy(false) }
    }, 550)
    return () => { stale = true; clearTimeout(t) }
  }, [q, near])
  const pick = (p: Place) => { typed.current = false; setQ(p.name); setHits(null); onPick(p) }
  const shown = hits ?? (typed.current && q.trim().length >= 3 ? [] : extra)
  return (
    <>
      <label className="field" style={{ fontSize: 17 }}><Icon n="search" />
        <input value={q} onChange={e => { typed.current = true; setQ(e.target.value) }} placeholder={placeholder} aria-label={placeholder} autoComplete="off" autoCorrect="off" enterKeyHint="search" />
      </label>
      {(shown.length > 0 || (hits && !busy)) && (
        <div className="cd place-list" style={{ padding: '2px 14px' }}>
          {shown.map((p, i) => (
            <button key={i + p.name + p.ll.join()} onClick={() => pick(p)}>
              <span style={{ color: 'var(--ink-3)', flex: 'none' }}><Icon n="pin" size={20} /></span>
              <span style={{ minWidth: 0 }}><b>{p.name}</b>{p.sub && <small>{p.sub}</small>}</span>
            </button>
          ))}
          {hits && !busy && hits.length === 0 && <p className="lbl" style={{ fontWeight: 400, padding: '14px 4px' }}>No place found for that. Try a street address.</p>}
        </div>
      )}
      {busy && !hits && <span className="lbl" style={{ fontWeight: 400, padding: '0 4px' }}>Searching</span>}
    </>
  )
}

/** an address box over a map: search, or move the map under the pin */
export function SpotPicker({ label, ll, onChange }: { label: string; ll: LL | null; onChange: (label: string, ll: LL) => void }) {
  const [here, setHere] = useState<LL | null>(ll)
  // with no spot yet, open the map on where the phone is
  useEffect(() => {
    if (ll || !navigator.geolocation) return
    navigator.geolocation.getCurrentPosition(p => setHere(h => h ?? [p.coords.longitude, p.coords.latitude]), () => undefined, { timeout: 6000, maximumAge: 60000 })
  }, [ll])
  const n = useRef(0)
  const moved = async (at: LL) => { const k = ++n.current; setHere(at); const name = await reverse(at); if (k === n.current) onChange(name, at) }
  return (
    <>
      <PlaceSearch value={label} placeholder="Search your address" near={here} onPick={p => { n.current++; setHere(p.ll); onChange(p.name, p.ll) }} />
      <SpotMap ll={ll ?? here} onMove={moved} />
      <span className="lbl" style={{ fontWeight: 400, padding: '0 4px' }}>Move the map to put the pin on the exact door or corner.</span>
    </>
  )
}

/** change your pickup spot, from You */
export default function Spot() {
  const { spotLabel, spotLL, saveProfile, pop } = useApp()
  const [v, setV] = useState<{ label: string; ll: LL | null }>({ label: spotLabel, ll: spotLL })
  return (
    <div className="layer white" style={{ display: 'flex', flexDirection: 'column' }}>
      <StatusBar />
      <div className="between" style={{ padding: '4px 20px 0' }}>
        <Press className="iconbtn" aria-label="Back" onClick={pop}><Icon n="back" size={20} /></Press>
        <span style={{ fontSize: 17, fontWeight: 600 }}>Pickup spot</span>
        <span style={{ width: 44 }} />
      </div>
      <div className="col" style={{ gap: 12, padding: '20px 24px 0', flex: 1, overflowY: 'auto' }}>
        <SpotPicker label={v.label} ll={v.ll} onChange={(label, ll) => setV({ label, ll })} />
      </div>
      <div style={{ padding: '12px 24px calc(28px + env(safe-area-inset-bottom))' }}>
        <Press className="btn" disabled={!v.ll} onClick={() => { void saveProfile({ spotLabel: v.label, spotLL: v.ll }); pop() }}>Save</Press>
      </div>
    </div>
  )
}
