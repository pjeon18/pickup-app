// Places, routes and line maths. Address search and routing use free public services:
// Photon, then Nominatim, for search (OpenStreetMap data) and the OSRM demo server for routes.
// Each falls back to a straight-line estimate, so a planned run never blocks on them.
export type LL = [number, number]   // [lng, lat]
export interface Place { name: string; sub: string; ll: LL }

const R = 6371000, rad = (d: number) => d * Math.PI / 180
/** metres between two points */
export function hav(a: LL, b: LL) {
  const dLat = rad(b[1] - a[1]), dLng = rad(b[0] - a[0])
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[1])) * Math.cos(rad(b[1])) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(h))
}

async function get(url: string, ms: number) {
  const c = new AbortController(), t = setTimeout(() => c.abort(), ms)
  try { const r = await fetch(url, { signal: c.signal }); if (!r.ok) throw new Error(String(r.status)); return await r.json() }
  finally { clearTimeout(t) }
}

const uniq = (xs: (string | undefined)[]) => xs.filter((x, i): x is string => !!x && xs.indexOf(x) === i)

/** search for an address or a place, nearest to `near` first */
export async function geocode(q: string, near?: LL): Promise<Place[]> {
  const text = q.trim()
  if (text.length < 3) return []
  try {
    const bias = near ? `&lat=${near[1]}&lon=${near[0]}` : ''
    const j = await get(`https://photon.komoot.io/api/?q=${encodeURIComponent(text)}&limit=6&lang=en${bias}`, 3500)
    const out: Place[] = (j.features ?? []).map((f: { geometry: { coordinates: LL }; properties: Record<string, string> }) => {
      const p = f.properties, street = uniq([p.housenumber, p.street]).join(' ')
      const name = p.name ?? (street || p.city || p.county || 'Place')
      return { name, sub: uniq([p.name ? street : undefined, p.city ?? p.county, p.state]).join(', '), ll: f.geometry.coordinates }
    })
    if (out.length) return out
  } catch { /* fall through to Nominatim */ }
  try {
    const box = near ? `&viewbox=${near[0] - 0.6},${near[1] + 0.5},${near[0] + 0.6},${near[1] - 0.5}` : ''
    const j = await get(`https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(text)}&format=jsonv2&limit=6&addressdetails=1${box}`, 6000)
    return (j as { lat: string; lon: string; name?: string; display_name: string; address?: Record<string, string> }[]).map(r => {
      const a = r.address ?? {}, street = uniq([a.house_number, a.road]).join(' ')
      const name = r.name || street || r.display_name.split(',')[0]
      return { name, sub: uniq([r.name ? street : undefined, a.city ?? a.town ?? a.village ?? a.county, a.state]).join(', '), ll: [+r.lon, +r.lat] as LL }
    })
  } catch { return [] }
}

/** a short street label for a point, e.g. "12 Mt Auburn St" */
export async function reverse(ll: LL): Promise<string> {
  try {
    const j = await get(`https://nominatim.openstreetmap.org/reverse?lat=${ll[1]}&lon=${ll[0]}&format=jsonv2&zoom=18&addressdetails=1`, 6000)
    const a = j.address ?? {}
    return uniq([a.house_number, a.road]).join(' ') || j.name || a.neighbourhood || a.suburb || 'Dropped pin'
  } catch { return 'Dropped pin' }
}

const coords = (pts: LL[]) => pts.map(p => `${p[0].toFixed(6)},${p[1].toFixed(6)}`).join(';')
const crow = (a: LL, b: LL) => Math.max(60, Math.round(hav(a, b) * 1.4 / 8.3))   // straight line, 1.4 detour, 30 km/h

export interface Route { legs: number[]; meters: number; geom: LL[]; rough?: boolean }
/** drive through the points in order: seconds for each leg, total metres, and the line to draw */
export async function route(pts: LL[]): Promise<Route> {
  try {
    const j = await get(`https://router.project-osrm.org/route/v1/driving/${coords(pts)}?overview=full&geometries=geojson`, 7000)
    const r = j.routes[0]
    return { legs: r.legs.map((l: { duration: number }) => Math.max(30, Math.round(l.duration))), meters: Math.round(r.distance), geom: r.geometry.coordinates }
  } catch {
    const legs = pts.slice(1).map((p, i) => crow(pts[i], p))
    return { legs, meters: Math.round(pts.slice(1).reduce((a, p, i) => a + hav(pts[i], p) * 1.4, 0)), geom: pts, rough: true }
  }
}
/** seconds to drive between every pair of points */
export async function table(pts: LL[]): Promise<number[][]> {
  try {
    const j = await get(`https://router.project-osrm.org/table/v1/driving/${coords(pts)}?annotations=duration`, 7000)
    return j.durations
  } catch { return pts.map(a => pts.map(b => a === b ? 0 : crow(a, b))) }
}

// ---------- a route as a measured line ----------
export interface Line { geom: LL[]; cum: number[]; cuts: number[] }
const lines = new WeakMap<LL[], Line>()
/** distances along the route, and where each waypoint (start, stops, destination) sits on it */
export function measure(geom: LL[], way: LL[]): Line {
  const hit = lines.get(geom)
  if (hit && hit.cuts.length === way.length) return hit
  const cum = [0]
  for (let i = 1; i < geom.length; i++) cum.push(cum[i - 1] + hav(geom[i - 1], geom[i]))
  const cuts: number[] = []
  let from = 0
  way.forEach((w, k) => {
    if (k === 0) { cuts.push(0); return }
    if (k === way.length - 1) { cuts.push(geom.length - 1); return }
    let best = from, bd = Infinity
    for (let i = from; i < geom.length; i++) { const d = hav(geom[i], w); if (d < bd) { bd = d; best = i } }
    cuts.push(best); from = best
  })
  const line = { geom, cum, cuts }
  lines.set(geom, line)
  return line
}
/** the point a given distance along the line */
export function pointAt(l: Line, dist: number): LL {
  const { geom, cum } = l
  if (dist <= 0) return geom[0]
  for (let i = 1; i < geom.length; i++) {
    if (cum[i] >= dist) { const k = (dist - cum[i - 1]) / (cum[i] - cum[i - 1] || 1); return [geom[i - 1][0] + (geom[i][0] - geom[i - 1][0]) * k, geom[i - 1][1] + (geom[i][1] - geom[i - 1][1]) * k] }
  }
  return geom[geom.length - 1]
}
/** how far along leg `leg` (0 to 1) a position is, from the nearest point of that leg */
export function legFrac(l: Line, leg: number, at: LL): number {
  const a = l.cuts[leg], b = l.cuts[leg + 1]
  if (a === undefined || b === undefined || b <= a) return 0
  let best = a, bd = Infinity
  for (let i = a; i <= b; i++) { const d = hav(l.geom[i], at); if (d < bd) { bd = d; best = i } }
  return (l.cum[best] - l.cum[a]) / (l.cum[b] - l.cum[a] || 1)
}
/** the line from its start up to a distance along it */
export function sliceTo(l: Line, dist: number): LL[] {
  const out: LL[] = []
  for (let i = 0; i < l.geom.length && l.cum[i] < dist; i++) out.push(l.geom[i])
  out.push(pointAt(l, dist))
  return out
}
