import { useEffect, useRef, useState } from 'react'
import type { GeoJSONSource, Map as MLMap, Marker } from 'maplibre-gl'
import { useApp, personName } from './store'
import { carAt, etaToStop, trail, type Sim } from './lib/run'
import type { LL } from './lib/geo'

// A real map in the app's muted style (D11): MapLibre drawing OpenFreeMap's Positron tiles (OpenStreetMap data).
// The library is loaded the first time a map is shown, so the app opens without it.
const STYLE = 'https://tiles.openfreemap.org/styles/positron'
type Lib = typeof import('maplibre-gl')
let lib: Promise<Lib> | null = null
const load = () => lib ??= Promise.all([import('maplibre-gl'), import('maplibre-gl/dist/maplibre-gl.css')]).then(([m]) => ((m as unknown as { default?: Lib }).default ?? m) as Lib)

export interface Mark { key: string; ll: LL; cls: string; html: string }
export interface MapLine { coords: LL[]; ink?: boolean; kind: 'route' | 'trail' }

const CAR = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 16.5v-4.6l1.9-4.5A2 2 0 0 1 7.2 6.2h9.6a2 2 0 0 1 1.8 1.2l1.9 4.5v4.6M3.5 12h17M3.5 16.5h17"/></svg>'
const FLAG = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M6 21V4M6 4h11l-2 4 2 4H6"/></svg>'
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!))

function useMap(interactive: boolean, center?: LL) {
  const el = useRef<HTMLDivElement>(null)
  const [map, setMap] = useState<MLMap | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let gone = false, m: MLMap | null = null
    load().then(L => {
      if (gone || !el.current) return
      m = new L.Map({ container: el.current, style: STYLE, center: center ?? [-71.1167, 42.3736], zoom: center ? 15 : 11, interactive, attributionControl: { compact: true } })
      m.on('load', () => {
        if (gone || !m) return
        m.addSource('lines', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } })
        const color = ['case', ['get', 'ink'], '#111112', '#2B4BFF']
        m.addLayer({ id: 'route-soft', type: 'line', source: 'lines', filter: ['==', ['get', 'kind'], 'route'], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': color as never, 'line-width': 6, 'line-opacity': ['case', ['get', 'ink'], 0.12, 0.28] as never } })
        m.addLayer({ id: 'route-dots', type: 'line', source: 'lines', filter: ['==', ['get', 'kind'], 'route'], layout: { 'line-cap': 'round' }, paint: { 'line-color': color as never, 'line-width': 2.5, 'line-dasharray': [0.4, 2.4], 'line-opacity': ['case', ['get', 'ink'], 0.5, 1] as never } })
        m.addLayer({ id: 'trail', type: 'line', source: 'lines', filter: ['==', ['get', 'kind'], 'trail'], layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': color as never, 'line-width': 4, 'line-opacity': ['case', ['get', 'ink'], 0.45, 1] as never } })
        el.current?.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show')   // credit stays behind the (i), closed
        setMap(m)
      })
    }).catch(() => setFailed(true))
    return () => { gone = true; m?.remove(); setMap(null) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return { el, map, failed }
}

/** lines and markers on the map; refits when `fit` changes */
export function LineMap({ lines, marks, fit, height, zoomTo }: { lines: MapLine[]; marks: Mark[]; fit: string; height: number; zoomTo?: LL | null }) {
  const { el, map, failed } = useMap(false)
  const live = useRef(new Map<string, { m: Marker; cls: string; html: string }>())
  const fitted = useRef('')
  useEffect(() => {
    if (!map) return
    ;(map.getSource('lines') as GeoJSONSource | undefined)?.setData({
      type: 'FeatureCollection',
      features: lines.filter(l => l.coords.length > 1).map(l => ({ type: 'Feature', properties: { ink: !!l.ink, kind: l.kind }, geometry: { type: 'LineString', coordinates: l.coords } })),
    })
    let stop = false
    load().then(L => {
      if (stop) return
      const want = new Set(marks.map(k => k.key))
      for (const [key, v] of live.current) if (!want.has(key)) { v.m.remove(); live.current.delete(key) }
      for (const k of marks) {
        const have = live.current.get(k.key)
        if (!have) {
          const d = document.createElement('div')
          d.className = k.cls; d.innerHTML = k.html
          live.current.set(k.key, { m: new L.Marker({ element: d }).setLngLat(k.ll).addTo(map), cls: k.cls, html: k.html })
        } else {
          have.m.setLngLat(k.ll)
          const d = have.m.getElement()
          if (have.cls !== k.cls) { for (const c of have.cls.split(' ')) d.classList.remove(c); for (const c of k.cls.split(' ')) d.classList.add(c); have.cls = k.cls }
          if (have.html !== k.html) { d.innerHTML = k.html; have.html = k.html }
        }
      }
      const key = fit + (zoomTo ? '|near' : '')
      if (fitted.current === key) return
      const first = !fitted.current
      fitted.current = key
      if (zoomTo) { map.easeTo({ center: zoomTo, zoom: 15.4, duration: 1400 }); return }
      const pts = [...marks.map(k => k.ll), ...lines.flatMap(l => l.kind === 'route' ? l.coords : [])]
      if (!pts.length) return
      const b = new L.LngLatBounds(pts[0], pts[0])
      for (const p of pts) b.extend(p)
      map.fitBounds(b, { padding: { top: 34, bottom: 30, left: 34, right: 34 }, maxZoom: 15.5, duration: first ? 0 : 900 })
    })
    return () => { stop = true }
  })
  useEffect(() => () => { for (const v of live.current.values()) v.m.remove(); live.current.clear() }, [map])
  return (
    <div className="map cd" style={{ height, position: 'relative', overflow: 'hidden' }}>
      <div ref={el} style={{ position: 'absolute', inset: 0 }} aria-label="Map" />
      {failed && <span className="lbl" style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center' }}>The map could not load</span>}
    </div>
  )
}

/** The route, each stop, and the car where it is right now (D32). Other cars out in the group (D37) are drawn in ink. */
export function RunMap({ sim, others = [], height = 200, focus }: { sim?: Sim; others?: Sim[]; height?: number; focus?: number }) {
  const name = useApp(s => s.name)
  const initial = (id: string) => esc((personName(id, name)[0] ?? '?').toUpperCase())
  const lines: MapLine[] = [], marks: Mark[] = []
  const draw = (s: Sim, ink: boolean) => {
    const way = [s.plan.fromLL, ...s.plan.stops.map(x => x.ll), s.plan.destLL]
    lines.push({ coords: s.plan.geom.length > 1 ? s.plan.geom : way, ink, kind: 'route' })
    const t = trail(s)
    if (t.length > 1) lines.push({ coords: t, ink, kind: 'trail' })
    marks.push({ key: `${s.id}-from`, ll: s.plan.fromLL, cls: 'mk-start', html: '' })
    s.plan.stops.forEach((st, i) => {
      const done = s.log[i]?.inAt !== undefined, mine = !ink && (st.id === 'me' || i === focus)
      const door = !ink && s.log[i]?.arrived !== undefined && !done
      marks.push({ key: `${s.id}-${st.id}`, ll: st.ll, cls: 'mk' + (ink ? ' ink' : '') + (done ? ' done' : mine ? ' mine' : '') + (door ? ' door' : ''), html: initial(st.id) })
    })
    marks.push({ key: `${s.id}-dest`, ll: s.plan.destLL, cls: 'mk-dest', html: FLAG })
    if (s.status !== 'arrived') marks.push({ key: `${s.id}-car`, ll: carAt(s), cls: 'mk-car' + (ink ? ' ink' : ''), html: ink ? initial(s.plan.driver) : CAR })
  }
  others.forEach(o => draw(o, true))
  if (sim) draw(sim, false)
  // car closing in (D39): within about a minute of your stop, the map eases in on your pin
  const k = sim?.role === 'rider' ? sim.plan.riders.indexOf('me') : -1
  const close = !!sim && k >= 0 && sim.status === 'live' && sim.log[k].inAt === undefined && (sim.log[k].arrived !== undefined || etaToStop(sim, k) < 75)
  const fit = [sim, ...others].filter(Boolean).map(s => `${s!.id}:${s!.plan.riders.join()}:${s!.plan.geom.length}`).join('|')
  return <LineMap lines={lines} marks={marks} fit={fit} height={height} zoomTo={close ? sim!.plan.stops[k].ll : null} />
}

/** the plan before it is sent: the route and the pickups, numbered in order */
export function PlanMap({ from, stops, dest, geom }: { from: LL; stops: { id: string; ll: LL }[]; dest: LL; geom: LL[] }) {
  const marks: Mark[] = [
    { key: 'from', ll: from, cls: 'mk-start', html: '' },
    ...stops.map((s, i) => ({ key: s.id, ll: s.ll, cls: 'mk mine still', html: String(i + 1) })),
    { key: 'dest', ll: dest, cls: 'mk-dest', html: FLAG },
  ]
  return <LineMap lines={[{ coords: geom.length > 1 ? geom : [from, ...stops.map(s => s.ll), dest], kind: 'trail' }]} marks={marks} fit={stops.map(s => s.id).join() + geom.length} height={200} />
}

/** pick a point by moving the map under a fixed pin */
export function SpotMap({ ll, onMove, height = 190 }: { ll: LL | null; onMove: (ll: LL) => void; height?: number }) {
  const { el, map, failed } = useMap(true, ll ?? undefined)
  const cb = useRef(onMove); cb.current = onMove
  const mine = useRef<LL | null>(null)
  useEffect(() => {
    if (!map) return
    const end = (e: { originalEvent?: unknown }) => { if (!e.originalEvent) return; const c = map.getCenter(); mine.current = [c.lng, c.lat]; cb.current(mine.current) }
    map.on('moveend', end)
    return () => { map.off('moveend', end) }
  }, [map])
  useEffect(() => {
    if (!map || !ll || (mine.current && mine.current[0] === ll[0] && mine.current[1] === ll[1])) return
    map.easeTo({ center: ll, zoom: Math.max(map.getZoom(), 15.5), duration: 700 })
  }, [map, ll])
  return (
    <div className="map cd" style={{ height, position: 'relative', overflow: 'hidden' }}>
      <div ref={el} style={{ position: 'absolute', inset: 0 }} aria-label="Map. Move it to place the pin." />
      <div style={{ position: 'absolute', left: '50%', top: '50%', transform: 'translate(-50%, -100%)', pointerEvents: 'none' }}>
        <svg width="40" height="48" viewBox="0 0 40 48" aria-hidden="true"><path d="M20 47S4 31 4 18a16 16 0 0 1 32 0c0 13-16 29-16 29z" fill="#2B4BFF" stroke="#fff" strokeWidth="3" /><circle cx="20" cy="18" r="6" fill="#fff" /></svg>
      </div>
      {failed && <span className="lbl" style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center' }}>The map could not load</span>}
    </div>
  )
}
