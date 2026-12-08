// The run model: the plan, and where a real run stands against it.
// Times are seconds on the app's clock (see lib/time.ts). A Sim is rebuilt from the database rows
// about once a second; nothing here is scripted.
import { legFrac, measure, pointAt, route, sliceTo, table, type LL } from './geo'

export type NodeId = string
/** your seat in a run; 'watch' = a run in your group you're not in */
export type Role = 'driver' | 'rider' | 'watch'

export const STOP = 60        // time the plan gives each stop when the driver hasn't set one (D20)
export const BUFFER = 120     // plan aims to arrive 2 min before an arrive-by time

export interface PlanStop { id: NodeId; arrive: number; depart: number; ll: LL; label: string }
export interface Plan {
  driver: NodeId; riders: NodeId[]; destName: string; destLL: LL; fromLL: LL
  mode: 'arrive' | 'leave'; target: number
  leave: number; arrive: number; legs: number[]; stops: PlanStop[]
  stopT: number   // time planned at each door: the driver's own wait time (D31)
  geom: LL[]; meters: number
}

/** leave, each stop's time and the arrival, from the leg times */
export function timesFor(legs: number[], mode: 'arrive' | 'leave', target: number, stopT: number) {
  const n = legs.length - 1
  const total = legs.reduce((a, b) => a + b, 0) + stopT * n
  const leave = mode === 'arrive' ? target - BUFFER - total : target
  let t = leave
  const stops = Array.from({ length: n }, (_, i) => { t += legs[i]; const a = t; t += stopT; return a })
  return { leave, stops, arrive: t + legs[n] }
}

function permutations<T>(xs: T[]): T[][] {
  if (xs.length <= 1) return [xs]
  return xs.flatMap((x, i) => permutations([...xs.slice(0, i), ...xs.slice(i + 1)]).map(p => [x, ...p]))
}
/** the pickup order with the shortest drive, from real drive times */
export async function bestOrder(from: LL, riders: { id: NodeId; ll: LL }[], dest: LL): Promise<NodeId[]> {
  if (riders.length < 2) return riders.map(r => r.id)
  const few = riders.slice(0, 7)   // 7 pickups is 5,040 orders; past that, keep the rest as picked
  const m = await table([from, ...few.map(r => r.ll), dest])
  const idx = few.map((_, i) => i + 1), last = few.length + 1
  let best = idx, bestT = Infinity
  for (const p of permutations(idx)) {
    const pts = [0, ...p, last]
    const t = pts.slice(1).reduce((a, q, i) => a + (m[pts[i]]?.[q] ?? 1e6), 0)
    if (t < bestT) { bestT = t; best = p }
  }
  return [...best.map(i => few[i - 1].id), ...riders.slice(7).map(r => r.id)]
}
export const routeFor = (from: LL, stops: LL[], dest: LL) => route([from, ...stops, dest])

// ---------- a run in progress ----------

export interface StopLog { arrived?: number; outside?: number; inAt?: number }   // seconds since plan.leave
export interface Sim {
  id: string; group: string
  plan: Plan
  role: Role
  status: 'scheduled' | 'live' | 'arrived'
  t: number            // seconds since plan.leave, now
  start: number        // when the driver actually left, in seconds since plan.leave (negative = early)
  seg: number          // index into segments: 0 = first leg, 1 = first stop, 2 = second leg …
  segStart: number     // t when the current segment began
  log: StopLog[]
  arrivedAt?: number
  seats: number        // riders the car takes
  open: boolean        // posted for friends to ask to join (D36)
  requests: NodeId[]   // asks waiting on the driver
  asked?: boolean      // you asked to join this one and the driver hasn't answered
  car?: LL             // the car's last reported position, when it is recent
  frac?: number        // how far along the current leg the car is, from that position
}

export const seatsLeft = (sim: Sim) => sim.seats - sim.plan.riders.length
/** Asking closes when the car is full or the driver has left the final stop (D36). */
export function joinClosed(sim: Sim): 'full' | 'past' | 'done' | null {
  if (sim.status === 'arrived') return 'done'
  if (seatsLeft(sim) <= 0) return 'full'
  if (sim.status === 'live' && sim.seg > sim.plan.riders.length * 2 - 1) return 'past'
  return null
}

export type Segment = { kind: 'leg' | 'stop'; i: number; plan: number }
export function segments(plan: Plan): Segment[] {
  const out: Segment[] = []
  plan.legs.forEach((l, i) => {
    out.push({ kind: 'leg', i, plan: l })
    if (i < plan.riders.length) out.push({ kind: 'stop', i, plan: plan.stopT })
  })
  return out
}
const segBegan = (sim: Sim, s: Segment) => s.kind === 'stop' ? sim.log[s.i]?.arrived : s.i === 0 ? sim.start : sim.log[s.i - 1]?.inAt
const segEnded = (sim: Sim, s: Segment) => s.kind === 'stop' ? sim.log[s.i]?.inAt : s.i < sim.plan.riders.length ? sim.log[s.i]?.arrived : sim.arrivedAt

/** Seconds since leave when the rider at stop i is outside and ready, or undefined. */
export function readyAt(sim: Sim, i: number): number | undefined {
  const log = sim.log[i]
  if (!log || log.outside === undefined) return undefined
  return log.arrived === undefined ? log.outside : Math.max(log.arrived, log.outside)
}

/** Seconds left on the leg being driven: from the car's position when it is known, from the plan otherwise. */
export function legLeft(sim: Sim) {
  const seg = segments(sim.plan)[sim.seg]
  if (sim.status !== 'live' || !seg || seg.kind !== 'leg') return 0
  const el = sim.t - sim.segStart
  return sim.frac !== undefined ? seg.plan * (1 - sim.frac) : Math.max(0, seg.plan - el)
}

/** Actual duration of each finished segment, and where the current one is heading. */
export function segmentActuals(sim: Sim) {
  return segments(sim.plan).map((s, k) => {
    const a = segBegan(sim, s), b = segEnded(sim, s)
    if (a !== undefined && b !== undefined) { const act = b - a; return { ...s, done: true, live: false, act, delta: act - s.plan } }
    if (k === sim.seg && sim.status === 'live') {
      const el = Math.max(0, sim.t - sim.segStart)
      // a leg with a known position is on course for elapsed + what is left; otherwise it can only run over
      const delta = s.kind === 'leg' && sim.frac !== undefined ? el + s.plan * (1 - sim.frac) - s.plan : Math.max(0, el - s.plan)
      return { ...s, done: false, live: true, act: el, delta }
    }
    return { ...s, done: false, live: false, act: 0, delta: 0 }
  })
}

/** Seconds behind (+) or ahead (−) of the plan right now, counting a late or early start. */
export function liveDelta(sim: Sim) {
  if (sim.status === 'scheduled') return Math.max(0, sim.t)   // not left yet: every second past the leave time is lost
  return sim.start + segmentActuals(sim).reduce((a, s) => a + (s.done || s.live ? s.delta : 0), 0)
}

export const eta = (sim: Sim) => sim.status === 'arrived' ? sim.plan.leave + (sim.arrivedAt ?? 0) : sim.plan.arrive + liveDelta(sim)

/** Seconds until the driver reaches stop i, from now. */
export function etaToStop(sim: Sim, i: number) {
  if (i < 0 || !sim.log[i] || sim.log[i].arrived !== undefined) return 0
  const planned = sim.plan.stops[i].arrive - sim.plan.leave
  return Math.max(0, planned + liveDelta(sim) - sim.t)
}

/** The time to be outside at stop i: the plan before the run starts, the car's expected arrival once it is moving. */
export const stopTime = (sim: Sim, i: number) => sim.status === 'live' && sim.log[i]?.arrived === undefined ? sim.plan.leave + sim.t + etaToStop(sim, i) : sim.plan.stops[i].arrive

export const ridersIn = (sim: Sim) => sim.log.filter(l => l.inAt !== undefined).length
export const stopsBefore = (sim: Sim, i: number) => sim.log.slice(0, i).filter(l => l.inAt === undefined).length

// ---------- the car on the map ----------
const way = (plan: Plan): LL[] => [plan.fromLL, ...plan.stops.map(s => s.ll), plan.destLL]
export const lineOf = (plan: Plan) => measure(plan.geom.length > 1 ? plan.geom : way(plan), way(plan))

/** how far along the whole route the car is, in metres */
export function carDist(sim: Sim) {
  const l = lineOf(sim.plan), end = l.cum[l.cum.length - 1]
  if (sim.status === 'scheduled') return 0
  if (sim.status === 'arrived') return end
  const seg = segments(sim.plan)[sim.seg]
  if (!seg) return end
  if (seg.kind === 'stop') return l.cum[l.cuts[seg.i + 1]]
  const a = l.cum[l.cuts[seg.i]], b = l.cum[l.cuts[seg.i + 1]]
  const k = sim.frac ?? Math.min(0.96, Math.max(0, (sim.t - sim.segStart) / (seg.plan || 1)))
  return a + (b - a) * k
}
/** Where the car is: its reported position when recent, otherwise its place along the route by the clock. */
export const carAt = (sim: Sim): LL => sim.status === 'live' && sim.car ? sim.car : pointAt(lineOf(sim.plan), carDist(sim))
/** The part of the route already driven. */
export const trail = (sim: Sim): LL[] => sim.status === 'scheduled' ? [] : sliceTo(lineOf(sim.plan), carDist(sim))
export const fracOnLeg = (plan: Plan, leg: number, at: LL) => legFrac(lineOf(plan), leg, at)
