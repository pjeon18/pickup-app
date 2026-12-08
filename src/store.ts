import { create } from 'zustand'
import {
  bestOrder, etaToStop, stopTime, fracOnLeg, joinClosed, routeFor, segments, stopsBefore, timesFor,
  type NodeId, type Plan, type Sim,
} from './lib/run'
import { hav, type LL, type Place, type Route } from './lib/geo'
import { clock, mins, mmss, off, ordinal } from './lib/format'
import { dayKey, iso, nowSod, sod, whenWord } from './lib/time'
import {
  TABLES, configured, currentUser, disablePush, emptyRaw, enablePush, loadAll, notify, pushIsOn, signIn, subscribe, supa,
  type Change, type MsgRow, type Note, type PersonRow, type Raw, type RunRow, type StopRow,
} from './cloud'

export type ScreenId = 'tabs' | 'onboarding' | 'plan' | 'driver' | 'rider' | 'splits' | 'arrived' | 'setup' | 'groups' | 'spot'
export type Transition = 'push' | 'sheet' | 'expand' | 'fade'
export interface Rect { t: number; r: number; b: number; l: number }
export interface Layer { key: string; id: ScreenId; tr: Transition; from?: Rect }
export interface Banner { id: number; title: string; body: string; at: number; run?: string }
export type Reaction = 'up' | 'down'
/** one line in a group's chat: an app status about a run (stops take reactions, D29) or a typed message (D34) */
export interface ChatItem {
  id: string; who: string; text: string; meta: string; day: string
  msg?: boolean; stop?: boolean; over?: boolean
  icon?: 'car' | 'check' | 'flag' | 'users' | 'pin'
  reactions: Record<Reaction, string[]>; mine?: Reaction
}
export interface Person { id: string; name: string; initial: string; spot: string; ll: LL | null; wait: number }
export interface Group { id: string; name: string; code: string; members: string[] }   // members: everyone but you
export interface Stat { miles: number; stops: number; trips: number; late: number; lateMin: number; rides: number }
export interface PastRun { driver: string; dest: string; pickups: number; arrived: string; margin: string; late?: boolean }
export type Tab = 'group' | 'stats' | 'you'
export type Boot = 'loading' | 'off' | 'schema' | 'error' | 'ready'

export interface Setup { mode: 'arrive' | 'leave' | 'open'; time: number; dest: Place | null; riders: NodeId[]; seats: number }
export interface Planned extends Route { from: LL; order: NodeId[] }

interface State {
  boot: Boot; bootError: string; online: boolean
  uid: string | null; invite: string | null
  name: string; spotLabel: string; spotLL: LL | null; waitLimit: number
  notifications: boolean; location: 'driving' | 'never'; onboarded: boolean
  raw: Raw
  people: Record<string, Person>
  groups: Group[]; group: string; chat: Record<string, ChatItem[]>; stats: Record<string, Stat>
  past: Record<string, PastRun[]>; places: Place[]
  day: string | null; composing: boolean
  stack: Layer[]; tab: Tab
  now: number
  sim: Sim | null; others: Sim[]; request: 'waiting' | null; asks: string[]
  setup: Setup; order: NodeId[]; planned: Planned | null; planning: boolean
  banners: Banner[]; toast: string | null
  fired: Record<string, boolean>

  push: (id: ScreenId, tr?: Transition, from?: Rect) => void
  pop: () => void
  popTo: (id: ScreenId) => void
  setTab: (t: Tab) => void
  set: (p: Partial<State>) => void
  start: () => Promise<void>
  refresh: () => Promise<void>
  makeAccount: (name: string) => Promise<boolean>
  saveProfile: (p: { name?: string; spotLabel?: string; spotLL?: LL | null; waitLimit?: number }) => Promise<void>
  setNotifications: (on: boolean) => Promise<string>
  setLocation: (v: 'driving' | 'never') => void
  finishOnboarding: () => void
  createGroup: (name: string) => Promise<boolean>
  joinGroup: (code: string) => Promise<boolean>
  askRide: () => void
  cancelRide: () => void
  openSetup: (p?: Partial<Setup>) => void
  setSetup: (p: Partial<Setup>) => void
  planRun: () => Promise<void>
  reorder: (o: NodeId[]) => void
  sendPlan: () => Promise<void>
  postOpen: () => Promise<void>
  answer: (id: NodeId, yes: boolean) => Promise<void>
  askJoin: (runId: string) => Promise<void>
  startRun: () => Promise<void>
  here: () => Promise<void>
  pickUp: () => Promise<void>
  nudge: () => void
  imOutside: () => Promise<void>
  cancelRun: () => Promise<void>
  leaveRun: () => Promise<void>
  dismissBanner: (id: number) => void
  showToast: (t: string) => void
  reactTo: (group: string, id: string, r: Reaction) => void
  sendMessage: (text: string) => void
  setGroup: (id: string) => void
  tick: () => void
}

let keyN = 0, bannerN = 0

/** where the home run card sits on the phone screen right now, if it's there */
function cardRect(): Rect | undefined {
  const el = document.querySelector('[data-runcard]'), sc = document.querySelector('.screen')
  if (!el || !sc) return undefined
  const a = sc.getBoundingClientRect(), r = el.getBoundingClientRect()
  return { t: r.top - a.top, l: r.left - a.left, r: a.right - r.right, b: a.bottom - r.bottom }
}
const layer = (id: ScreenId, tr: Transition = 'push', from?: Rect): Layer => ({ key: `${id}-${++keyN}`, id, tr, from })

export const MAX_CARS = 2 // drivers out at once in one group (D37)
const LATE = 5 * 60       // in-app "late" line (D17)
const GEOFENCE = 70       // metres from a stop at which the car counts as there
const CAR_FRESH = 75      // seconds a reported position stays trusted

const ls = {
  get: (k: string) => { try { return localStorage.getItem('pickup-app-' + k) } catch { return null } },
  set: (k: string, v: string) => { try { localStorage.setItem('pickup-app-' + k, v) } catch { /* private mode */ } },
}
const roundUp5 = (s: number) => Math.ceil(s / 300) * 300
const defaultSetup = (): Setup => ({ mode: 'arrive', time: roundUp5(nowSod() + 60 * 60), dest: null, riders: [], seats: 4 })
const list = (xs: string[]) => xs.join(', ').replace(/, ([^,]*)$/, ' and $1')
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`

export const personName = (id: NodeId, me: string) => id === 'me' ? me : (useApp.getState().people[id]?.name ?? 'Someone')
export const person = (id: NodeId): Person => useApp.getState().people[id] ?? { id, name: 'Someone', initial: '?', spot: '', ll: null, wait: 60 }
export const myStop = (sim: Sim) => sim.plan.riders.indexOf('me')
export const activeCars = (s: { sim: Sim | null; others: Sim[]; group: string }) =>
  [s.sim, ...s.others].filter((x): x is Sim => !!x && x.status !== 'arrived' && x.group === s.group)

// ---------- database rows → what the screens read ----------

const rowOf = (raw: Raw, id: string) => raw.runs.find(r => r.id === id)
const insOf = (raw: Raw, id: string) => raw.stops.filter(s => s.run_id === id && s.status === 'in').sort((a, b) => a.idx - b.idx || a.created_at.localeCompare(b.created_at))

function toSim(raw: Raw, run: RunRow, uid: string, now: number): Sim {
  const pid = (id: string) => id === uid ? 'me' : id
  const ins = insOf(raw, run.id)
  const leave = sod(run.leave_at)!
  const rel = (t: string | null) => t ? sod(t)! - leave : undefined
  const legs = run.legs.length === ins.length + 1 ? run.legs : Array.from({ length: ins.length + 1 }, (_, i) => run.legs[i] ?? 300)
  const fallback = timesFor(legs, 'leave', leave, run.stop_secs)
  const plan: Plan = {
    driver: pid(run.driver), riders: ins.map(s => pid(s.rider)), destName: run.dest_name, destLL: [run.dest_lng, run.dest_lat], fromLL: [run.from_lng, run.from_lat],
    mode: run.mode, target: sod(run.target)!, leave, arrive: sod(run.arrive_plan)!, legs, stopT: run.stop_secs,
    stops: ins.map((s, i) => { const a = sod(s.arrive_plan) ?? fallback.stops[i]; return { id: pid(s.rider), arrive: a, depart: a + run.stop_secs, ll: [s.lng ?? run.dest_lng, s.lat ?? run.dest_lat] as LL, label: s.label ?? '' } }),
    geom: run.geom ?? [], meters: run.meters,
  }
  const log = ins.map(s => ({ arrived: rel(s.door_at), outside: rel(s.outside_at), inAt: rel(s.in_at) }))
  const start = rel(run.started_at) ?? 0
  let seg = 0, segStart = start
  log.forEach((l, i) => {
    if (l.arrived !== undefined) { seg = 2 * i + 1; segStart = l.arrived }
    if (l.inAt !== undefined) { seg = 2 * i + 2; segStart = l.inAt }
  })
  const asked = raw.stops.filter(s => s.run_id === run.id && s.status === 'asked')
  const sim: Sim = {
    id: run.id, group: run.group_id, plan,
    role: run.driver === uid ? 'driver' : ins.some(s => s.rider === uid) ? 'rider' : 'watch',
    status: run.status === 'cancelled' ? 'arrived' : run.status,
    t: now - leave, start, seg, segStart, log, arrivedAt: rel(run.arrived_at),
    seats: run.seats, open: run.open, requests: asked.map(s => pid(s.rider)), asked: asked.some(s => s.rider === uid),
  }
  if (sim.status === 'live') {
    const car = raw.cars.find(c => c.run_id === run.id)
    if (car && now - sod(car.at)! < CAR_FRESH) {
      sim.car = [car.lng, car.lat]
      const s = segments(plan)[seg]
      if (s?.kind === 'leg' && plan.geom.length > 1) sim.frac = Math.min(1, Math.max(0, fracOnLeg(plan, s.i, sim.car)))
    }
  }
  return sim
}

/** a run still counts as on while it is planned for the last 6 hours, live for the last 12, or arrived within the last 2 */
function isOn(r: RunRow, now: number) {
  if (r.status === 'scheduled') return now - sod(r.leave_at)! < 6 * 3600
  if (r.status === 'live') return now - (sod(r.started_at) ?? now) < 12 * 3600
  return false
}

/** the parts that change only when the data does: people, groups, chat, stats, past days */
function deriveData(raw: Raw, uid: string, group: string) {
  const pid = (id: string) => id === uid ? 'me' : id
  const people: Record<string, Person> = {}
  for (const p of raw.people) {
    people[pid(p.user_id)] = { id: pid(p.user_id), name: p.name, initial: (p.name[0] ?? '?').toUpperCase(), spot: p.spot_label ?? '', ll: p.spot_lat != null && p.spot_lng != null ? [p.spot_lng, p.spot_lat] : null, wait: p.wait_secs }
  }
  const groups: Group[] = [...raw.groups].sort((a, b) => a.created_at.localeCompare(b.created_at)).map(g => ({
    id: g.id, name: g.name, code: g.code,
    members: raw.members.filter(m => m.group_id === g.id && m.user_id !== uid).sort((a, b) => a.joined_at.localeCompare(b.joined_at)).map(m => m.user_id),
  }))
  const g = groups.some(x => x.id === group) ? group : (groups[0]?.id ?? '')
  const chat: Record<string, ChatItem[]> = {}
  const reacts = new Map<string, { up: string[]; down: string[]; mine?: Reaction }>()
  for (const r of raw.reacts) {
    const e = reacts.get(r.message_id) ?? { up: [], down: [] }
    e[r.r].push(pid(r.user_id)); if (r.user_id === uid) e.mine = r.r
    reacts.set(r.message_id, e)
  }
  for (const m of raw.msgs) {
    const r = reacts.get(m.id)
    ;(chat[m.group_id] ??= []).push({
      id: m.id, who: pid(m.who), text: m.text, meta: m.kind === 'msg' ? clock(sod(m.created_at)!) : m.meta, day: dayKey(m.created_at),
      msg: m.kind === 'msg', stop: m.stop, over: m.over, icon: m.icon ?? undefined,
      reactions: { up: r?.up ?? [], down: r?.down ?? [] }, mine: r?.mine,
    })
  }
  const zero = (): Stat => ({ miles: 0, stops: 0, trips: 0, late: 0, lateMin: 0, rides: 0 })
  const stats: Record<string, Stat> = {}
  const past: Record<string, PastRun[]> = {}
  const seen = new Set<string>(), places: Place[] = []
  for (const r of [...raw.runs].reverse()) {
    if (r.group_id !== g) continue
    if (!seen.has(r.dest_name) && places.length < 5) { seen.add(r.dest_name); places.push({ name: r.dest_name, sub: 'You went here before', ll: [r.dest_lng, r.dest_lat] }) }
    if (r.status !== 'arrived' || !r.arrived_at) continue
    const ins = insOf(raw, r.id)
    const d = (stats[pid(r.driver)] ??= zero())
    d.miles += r.meters / 1609.34; d.stops += ins.length; d.trips += 1
    for (const s of ins) {
      const st = (stats[pid(s.rider)] ??= zero())
      st.rides += 1
      const wait = s.in_at && s.door_at ? (new Date(s.in_at).getTime() - new Date(s.door_at).getTime()) / 1000 : 0
      if (wait > LATE) { st.late += 1; st.lateMin += Math.round((wait - r.stop_secs) / 60) }
    }
    const abs = sod(r.arrived_at)!, spare = sod(r.target)! - abs, byTime = r.mode === 'arrive'
    ;(past[dayKey(r.arrived_at)] ??= []).unshift({
      driver: pid(r.driver), dest: r.dest_name, pickups: ins.length, arrived: clock(abs),
      margin: !byTime ? plural(ins.length, 'pickup') : spare >= 0 ? `${off(spare)} to spare` : `${off(spare)} late`, late: byTime && spare < 0,
    })
  }
  for (const s of Object.values(stats)) s.miles = Math.round(s.miles)
  const me = raw.people.find(p => p.user_id === uid)
  return {
    people, groups, group: g, chat, stats, past, places,
    ...(me ? { name: me.name, spotLabel: me.spot_label ?? '', spotLL: people.me.ll, waitLimit: me.wait_secs } : {}),
  }
}

/** the parts that move with the clock: your run, the other cars, and who is asking for a ride */
function deriveLive(raw: Raw, uid: string, group: string, now: number) {
  const on = raw.runs.filter(r => isOn(r, now))
  const mineRow = (r: RunRow) => r.driver === uid || raw.stops.some(s => s.run_id === r.id && s.rider === uid && s.status === 'in')
  const mine = on.filter(mineRow).sort((a, b) => (a.status === 'live' ? 0 : 1) - (b.status === 'live' ? 0 : 1) || a.leave_at.localeCompare(b.leave_at))[0]
    ?? raw.runs.filter(r => r.status === 'arrived' && r.arrived_at && now - sod(r.arrived_at)! < 2 * 3600 && mineRow(r)).sort((a, b) => b.arrived_at!.localeCompare(a.arrived_at!))[0]
  const sim = mine ? toSim(raw, mine, uid, now) : null
  const others = on.filter(r => r.group_id === group && r.id !== mine?.id).map(r => toSim(raw, r, uid, now))
  const inCar = new Set(on.flatMap(r => [r.driver, ...raw.stops.filter(s => s.run_id === r.id && s.status === 'in').map(s => s.rider)]))
  const fresh = raw.asks.filter(a => a.group_id === group && Date.now() - new Date(a.created_at).getTime() < 6 * 3600000 && !inCar.has(a.user_id))
  return {
    sim, others,
    request: fresh.some(a => a.user_id === uid) ? 'waiting' as const : null,
    asks: fresh.filter(a => a.user_id !== uid).map(a => a.user_id),
  }
}

/** roughly how many minutes one more pickup at the end adds: the detour by straight line, plus the wait at the door */
export function addCost(sim: Sim, ll: LL | null) {
  if (!ll) return 0
  const last = sim.plan.stops.length ? sim.plan.stops[sim.plan.stops.length - 1].ll : sim.plan.fromLL
  const crow = (a: LL, b: LL) => hav(a, b) * 1.4 / 8.3
  return Math.max(1, Math.round((crow(last, ll) + crow(ll, sim.plan.destLL) - crow(last, sim.plan.destLL) + sim.plan.stopT) / 60))
}

const position = (ms: number) => new Promise<LL | null>(res => {
  if (!navigator.geolocation) return res(null)
  const t = setTimeout(() => res(null), ms + 500)
  navigator.geolocation.getCurrentPosition(p => { clearTimeout(t); res([p.coords.longitude, p.coords.latitude]) }, () => { clearTimeout(t); res(null) }, { enableHighAccuracy: true, timeout: ms, maximumAge: 30000 })
})

export const useApp = create<State>((set, get) => {
  const banner = (title: string, body: string, run?: string) => {
    const b: Banner = { id: ++bannerN, title, body, at: get().now, run }
    set({ banners: [b] })   // newest replaces the one on screen
  }
  const fire = (k: string) => { if (get().fired[k]) return false; set(s => ({ fired: { ...s.fired, [k]: true } })); return true }
  const name = (id: NodeId) => personName(id, get().name)
  const fail = (what: string, e: { message?: string } | null) => { if (e) get().showToast(`${what}: ${e.message ?? 'no connection'}`); return !!e }

  const rederive = (raw = get().raw) => {
    const { uid, group } = get()
    if (!uid) return
    const data = deriveData(raw, uid, group)
    set({ raw, ...data, ...deriveLive(raw, uid, data.group, nowSod()), now: nowSod() })
  }
  /** put a row into the local copy (insert or update), the same way a live change arrives */
  const apply = (table: string, row: Record<string, unknown>, del = false) => {
    const t = TABLES[table]
    if (!t) return
    const raw = get().raw
    const same = (x: Record<string, unknown>) => t.key.every(k => x[k] === row[k])
    const cur = raw[t.list] as unknown as Record<string, unknown>[]
    const next = del ? cur.filter(x => !same(x)) : cur.some(same) ? cur.map(x => same(x) ? { ...x, ...row } : x) : [...cur, row]
    rederive({ ...raw, [t.list]: next } as Raw)
  }
  const findRow = (table: string, row: Record<string, unknown>) => {
    const t = TABLES[table]
    return (get().raw[t.list] as unknown as Record<string, unknown>[]).find(x => t.key.every(k => x[k] === row[k]))
  }

  /** a status line in the group's chat */
  const post = async (group_id: string, text: string, meta: string, o: { stop?: boolean; over?: boolean; icon?: MsgRow['icon']; run_id?: string } = {}) => {
    const { data } = await supa.from('pickup_messages').insert({ group_id, who: get().uid, kind: 'status', text, meta, icon: o.icon ?? 'car', stop: !!o.stop, over: !!o.over, run_id: o.run_id ?? null }).select().single()
    if (data) apply('pickup_messages', data)
  }

  /** people we have a membership for but no profile yet (someone just joined) */
  let peopleTimer: ReturnType<typeof setTimeout> | undefined
  const ensurePeople = () => {
    clearTimeout(peopleTimer)
    peopleTimer = setTimeout(async () => {
      const { raw } = get()
      const known = new Set(raw.people.map(p => p.user_id))
      const need = [...new Set(raw.members.map(m => m.user_id).filter(id => !known.has(id)))]
      if (!need.length) return
      const { data } = await supa.from('pickup_people').select('*').in('user_id', need)
      for (const p of (data ?? []) as PersonRow[]) apply('pickup_people', p as unknown as Record<string, unknown>)
    }, 600)
  }

  /** re-route a run you drive after its riders change; the leave time never moves (D36) */
  const replan = async (runId: string, add?: StopRow) => {
    const raw = get().raw, run = rowOf(raw, runId)
    if (!run) return
    const ins = insOf(raw, runId).filter(s => s.rider !== add?.rider)
    const all = add ? [...ins, add] : ins
    const r = await routeFor([run.from_lng, run.from_lat], all.map(s => [s.lng!, s.lat!] as LL), [run.dest_lng, run.dest_lat])
    const leave = sod(run.leave_at)!, t = timesFor(r.legs, 'leave', leave, run.stop_secs)
    const upd = await supa.from('pickup_runs').update({ legs: r.legs, meters: r.meters, geom: r.geom, arrive_plan: iso(t.arrive) }).eq('id', runId).select().single()
    if (fail('Could not update the route', upd.error)) return
    await Promise.all(all.map((s, i) => supa.from('pickup_stops').update({ status: 'in', idx: i, arrive_plan: iso(t.stops[i]) }).eq('run_id', runId).eq('rider', s.rider)))
    let next = { ...get().raw }
    next.runs = next.runs.map(x => x.id === runId ? upd.data as RunRow : x)
    next.stops = next.stops.map(s => { const i = all.findIndex(a => a.rider === s.rider); return s.run_id === runId && i >= 0 ? { ...s, status: 'in' as const, idx: i, arrive_plan: iso(t.stops[i]) } : s })
    rederive(next)
    return t
  }

  /** what a change from someone else means for you, said as a banner */
  const hear = (c: Change, before: Record<string, unknown> | undefined) => {
    const { uid, raw, sim } = get()
    if (!uid) return
    if (c.table === 'pickup_stops') {
      const s = c.row as unknown as StopRow, was = before as unknown as StopRow | undefined
      const run = rowOf(raw, s.run_id ?? (was?.run_id as string))
      if (!run) return
      if (c.type === 'DELETE') {
        if (run.driver === uid && was?.status === 'in' && run.status !== 'arrived') { get().showToast(`${name(was.rider)} left the run`); void replan(run.id) }
        return
      }
      if (run.driver === uid) {
        if (s.status === 'asked' && !was && sim?.id === run.id) banner(`${name(s.rider)} asks to join`, `Adds about ${addCost(sim, s.lng != null ? [s.lng, s.lat!] : null)} min to the drive.`, run.id)
        if (s.outside_at && !was?.outside_at) banner(`${name(s.rider)} is outside`, s.door_at ? 'Ready at the door.' : 'Ready before you get there.', run.id)
        return
      }
      const mine = get().sim
      if (!mine || mine.id !== run.id || mine.role !== 'rider') return
      const k = myStop(mine), driver = name(mine.plan.driver)
      if (s.rider === uid) {
        if (s.status === 'in' && was?.status !== 'in') banner(was ? `${driver} added you` : `${driver}'s driving ${whenWord(mine.plan.leave).toLowerCase()}`, `You're ${ordinal(k + 1)}. Be outside at ${clock(mine.plan.stops[k].arrive)}.`, run.id)
        if (s.door_at && !was?.door_at && !s.outside_at) banner(`${driver}'s outside`, 'At your stop.', run.id)
      } else if (s.in_at && !was?.in_at && mine.log[k].inAt === undefined) {
        const n = stopsBefore(mine, k)
        banner(`${name(s.rider)}'s in`, n === 0 ? `You're next · ${mins(etaToStop(mine, k))} min. Be outside at ${clock(stopTime(mine, k))}.` : `${plural(n, 'stop')} before you · ${mins(etaToStop(mine, k))} min.`, run.id)
      }
      return
    }
    if (c.table === 'pickup_runs' && c.type === 'UPDATE') {
      const r = c.row as unknown as RunRow, was = before as unknown as RunRow | undefined
      const mine = get().sim
      if (r.driver === uid || !mine || mine.id !== r.id || mine.role !== 'rider' || !was) return
      const k = myStop(mine)
      if (r.status === 'live' && was.status === 'scheduled' && mine.log[k].inAt === undefined) {
        const n = stopsBefore(mine, k)
        banner(`${name(mine.plan.driver)}'s on the way`, `${n === 0 ? "You're first" : `${plural(n, 'stop')} before you`} · ${mins(etaToStop(mine, k))} min.`, r.id)
      }
      if (r.status === 'arrived' && was.status === 'live') banner(`Arrived at ${r.dest_name}`, `${clock(sod(r.arrived_at)!)}.`, r.id)
      if (r.status === 'cancelled' && was.status !== 'cancelled') banner(`${name(mine.plan.driver)} cancelled the drive`, `${r.dest_name} is off.`)
      return
    }
    if (c.table === 'pickup_asks' && c.type === 'INSERT' && c.row.user_id !== uid) {
      const g = raw.groups.find(x => x.id === c.row.group_id)
      setTimeout(() => banner(`${name(c.row.user_id as string)} needs a ride`, g ? `In ${g.name}. Tap "I'll drive" on Home to offer.` : ''), 700)
    }
  }

  const onChange = (c: Change) => {
    const row = c.type === 'DELETE' ? c.old : c.row
    const before = findRow(c.table, row)
    if (c.table === 'pickup_runs' && c.row.status === 'cancelled') { apply(c.table, row); hear(c, before); apply(c.table, row, true); return }
    apply(c.table, row, c.type === 'DELETE')
    hear(c, before)
    if (c.table === 'pickup_members') {
      if (c.type === 'DELETE' && before?.user_id === get().uid) void get().refresh()
      else ensurePeople()
    }
  }

  // ---------- driving: report the car, and notice when it reaches a stop ----------
  let watch: number | null = null, lastSent = 0, wake: { release: () => Promise<void> } | null = null
  const track = () => {
    const { sim, location } = get()
    const want = !!sim && sim.role === 'driver' && sim.status === 'live' && location === 'driving' && 'geolocation' in navigator
    if (want && watch === null) {
      watch = navigator.geolocation.watchPosition(p => {
        const s = get().sim
        if (!s || s.role !== 'driver' || s.status !== 'live') return
        const at: LL = [p.coords.longitude, p.coords.latitude]
        const row = { run_id: s.id, lat: at[1], lng: at[0], at: new Date().toISOString() }
        apply('pickup_cars', row)
        if (Date.now() - lastSent > 4000) { lastSent = Date.now(); void supa.from('pickup_cars').upsert(row) }
        const seg = segments(s.plan)[s.seg]
        if (seg?.kind !== 'leg') return
        const target = seg.i < s.plan.stops.length ? s.plan.stops[seg.i].ll : s.plan.destLL
        if (hav(at, target) < GEOFENCE && s.t - s.segStart > 20 && fire(`${s.id}-here-${s.seg}`)) void get().here()
      }, () => undefined, { enableHighAccuracy: true, maximumAge: 2000, timeout: 20000 })
      const nav = navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } }
      nav.wakeLock?.request('screen').then(w => { wake = w }).catch(() => undefined)   // keep the screen on while you drive
    } else if (!want && watch !== null) {
      navigator.geolocation.clearWatch(watch); watch = null
      void wake?.release().catch(() => undefined); wake = null
    }
  }

  const myRun = () => { const { sim, raw } = get(); return sim && sim.status !== 'arrived' ? rowOf(raw, sim.id) : undefined }
  const ridersToTell = (sim: Sim, f: (id: string, k: number) => Note | null) =>
    sim.plan.riders.map((id, k) => id === 'me' ? null : f(id, k)).filter((n): n is Note => !!n)

  return {
    boot: 'loading', bootError: '', online: true,
    uid: null, invite: new URLSearchParams(location.search).get('g')?.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6) || null,
    name: '', spotLabel: '', spotLL: null, waitLimit: 60,
    notifications: false, location: ls.get('location') === 'never' ? 'never' : 'driving', onboarded: false,
    raw: emptyRaw(), people: {},
    groups: [], group: ls.get('group') ?? '', chat: {}, stats: {}, past: {}, places: [],
    day: null, composing: false,
    stack: [layer('onboarding', 'fade')], tab: 'group',
    now: nowSod(),
    sim: null, others: [], request: null, asks: [],
    setup: defaultSetup(), order: [], planned: null, planning: false,
    banners: [], toast: null, fired: {},

    push: (id, tr = 'push', from) => set(s => ({ stack: [...s.stack, layer(id, tr, from)] })),
    pop: () => {
      const { stack } = get()
      if (stack.length < 2) return
      const top = stack[stack.length - 1]
      if (top.tr === 'expand') {
        // shrink back into wherever the card is now, not where it was when the screen opened
        const from = cardRect()
        set({ stack: [...stack.slice(0, -1), from ? { ...top, from } : { ...top, tr: 'fade' }] })
        requestAnimationFrame(() => set(s => ({ stack: s.stack.slice(0, -1) })))
        return
      }
      set({ stack: stack.slice(0, -1) })
    },
    popTo: id => {
      const { stack } = get()
      const i = stack.map(l => l.id).lastIndexOf(id)
      if (i < 0) return
      // layers that close together fade out; their cards may no longer exist
      set({ stack: stack.map((l, k) => k > i && l.tr === 'expand' ? { ...l, tr: 'fade' } : l) })
      requestAnimationFrame(() => set(s => ({ stack: s.stack.slice(0, i + 1) })))
    },
    setTab: tab => set({ tab }),
    set: p => set(p as Partial<State>),

    /** open the app: find the account on this phone, load its groups, and start listening */
    start: async () => {
      if (!configured) { set({ boot: 'off' }); return }
      const uid = await currentUser()
      set({ uid })
      if (!uid) { set({ boot: 'ready' }); return }   // no account yet: onboarding makes one
      await get().refresh()
      if (get().boot !== 'ready') return
      const has = get().raw.people.some(p => p.user_id === uid)
      if (has && (ls.get('onboarded') || get().groups.length)) { ls.set('onboarded', '1'); set({ onboarded: true, stack: [layer('tabs', 'fade')] }) }
      void pushIsOn().then(on => set({ notifications: on }))
      let up = true
      subscribe(onChange, ok => { if (ok && !up) void get().refresh(); up = ok; set({ online: ok }) })
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') void get().refresh() })
      const { invite, onboarded } = get()
      if (invite && onboarded) void get().joinGroup(invite)
    },
    refresh: async () => {
      const r = await loadAll()
      if (r.error) { if (get().boot === 'loading') set({ boot: r.error === 'schema' ? 'schema' : 'error', bootError: r.error }); return }
      // keep a position this phone reported more recently than the server copy
      const local = get().raw.cars
      const cars = r.raw!.cars.map(c => { const l = local.find(x => x.run_id === c.run_id); return l && l.at > c.at ? l : c })
      set({ boot: 'ready' })
      rederive({ ...r.raw!, cars })
    },

    makeAccount: async nm => {
      const r = await signIn()
      if (r.error || !r.uid) { get().showToast(r.error ?? 'Could not start your account.'); return false }
      const clean = nm.trim().slice(0, 20)
      const { error } = await supa.from('pickup_people').upsert({ user_id: r.uid, name: clean })
      if (error) {
        if (/does not exist|Could not find|PGRST205/i.test(error.message + error.code)) set({ boot: 'schema' })
        else get().showToast(`Could not save your name: ${error.message}`)
        return false
      }
      set({ uid: r.uid, name: clean })
      await get().start()
      return get().boot === 'ready'
    },
    saveProfile: async p => {
      const { uid } = get()
      set({ ...(p.name !== undefined ? { name: p.name } : {}), ...(p.spotLabel !== undefined ? { spotLabel: p.spotLabel } : {}), ...(p.spotLL !== undefined ? { spotLL: p.spotLL } : {}), ...(p.waitLimit !== undefined ? { waitLimit: p.waitLimit } : {}) })
      if (!uid) return
      const row: Record<string, unknown> = {}
      if (p.name !== undefined) row.name = p.name.trim().slice(0, 20) || get().name
      if (p.spotLabel !== undefined) row.spot_label = p.spotLabel || null
      if (p.spotLL !== undefined) { row.spot_lat = p.spotLL?.[1] ?? null; row.spot_lng = p.spotLL?.[0] ?? null }
      if (p.waitLimit !== undefined) row.wait_secs = p.waitLimit
      const { data, error } = await supa.from('pickup_people').update(row).eq('user_id', uid).select().single()
      if (!fail('Could not save', error) && data) apply('pickup_people', data)
    },
    setNotifications: async on => {
      const { uid } = get()
      if (!uid) return 'Make your account first.'
      if (!on) { await disablePush(); set({ notifications: false }); return '' }
      const why = await enablePush(uid)
      set({ notifications: !why })
      return why
    },
    setLocation: v => { ls.set('location', v); set({ location: v }) },
    finishOnboarding: () => { ls.set('onboarded', '1'); set({ onboarded: true, stack: [layer('tabs', 'fade')], tab: 'group' }) },

    createGroup: async nm => {
      const { data, error } = await supa.rpc('pickup_create_group', { p_name: nm.trim().slice(0, 30) })
      if (fail('Could not start the group', error) || !data) return false
      await get().refresh()
      get().setGroup((data as { id: string }).id)
      return true
    },
    joinGroup: async code => {
      const { data, error } = await supa.rpc('pickup_join', { p_code: code })
      if (fail('Could not join', error)) return false
      if (!data) { get().showToast('That invite code did not match a group'); return false }
      const had = get().groups.some(g => g.id === data)
      await get().refresh()
      get().setGroup(data as string)
      set({ invite: null })
      const q = new URLSearchParams(location.search); q.delete('g')
      history.replaceState(null, '', location.pathname + (q.size ? `?${q}`.replace(/=(&|$)/g, '$1') : ''))
      const g = get().groups.find(x => x.id === data)
      if (g && !had) {
        get().showToast(`Joined ${g.name}`)
        notify(g.id, g.members.map(to => ({ to, title: `${get().name} joined ${g.name}`, body: 'They can ask for rides and drive now.' })))
      }
      return true
    },

    askRide: async () => {
      const { uid, group, name: me, groups, sim } = get()
      if (!uid || !group) return
      if (sim && sim.status !== 'arrived') { get().showToast("You're already in a run"); return }
      const row = { group_id: group, user_id: uid, created_at: new Date().toISOString() }
      apply('pickup_asks', row)
      const { error } = await supa.from('pickup_asks').upsert(row)
      if (fail('Could not ask', error)) { apply('pickup_asks', row, true); return }
      void post(group, `${me} needs a ride`, get().spotLabel ? `From ${get().spotLabel}` : 'Asking the group', { icon: 'pin' })
      notify(group, (groups.find(g => g.id === group)?.members ?? []).map(to => ({ to, title: `${me} needs a ride`, body: 'Open Pick Up to offer a seat.' })))
    },
    cancelRide: async () => {
      const { uid, group } = get()
      if (!uid) return
      apply('pickup_asks', { group_id: group, user_id: uid }, true)
      await supa.from('pickup_asks').delete().eq('group_id', group).eq('user_id', uid)
    },

    openSetup: p => { set(s => ({ setup: { ...defaultSetup(), ...p }, planned: null, order: [], stack: [...s.stack, layer('setup', 'sheet')] })) },
    setSetup: p => set(s => ({ setup: { ...s.setup, ...p } })),
    /** work out where you start, the shortest pickup order, and the route */
    planRun: async () => {
      const { setup, location: loc, spotLL } = get()
      if (!setup.dest) return
      set(s => ({ planning: true, planned: null, order: setup.riders, stack: [...s.stack.filter(l => l.id !== 'setup'), layer('plan', 'push')] }))
      const from = (loc === 'driving' ? await position(4000) : null) ?? spotLL
      if (!from) { set({ planning: false }); get().pop(); get().showToast('Set your pickup spot in You, or allow location, so the app knows where you start'); return }
      const riders = setup.riders.map(id => ({ id, ll: person(id).ll! }))
      const order = await bestOrder(from, riders, setup.dest.ll)
      const r = await routeFor(from, order.map(id => person(id).ll!), setup.dest.ll)
      set({ planning: false, order, planned: { ...r, from, order } })
      if (r.rough) get().showToast('Could not reach the route service. Times are estimates.')
    },
    reorder: order => {
      set({ order })
      const { planned, setup } = get()
      if (!planned || !setup.dest) return
      const key = order.join()
      setTimeout(async () => {
        if (get().order.join() !== key || get().planned?.order.join() === key) return
        const r = await routeFor(planned.from, order.map(id => person(id).ll!), setup.dest!.ll)
        if (get().order.join() === key) set({ planned: { ...r, from: planned.from, order } })
      }, 450)
    },
    sendPlan: async () => {
      const { setup, planned, uid, group, waitLimit, name: me } = get()
      if (!planned || !setup.dest || !uid) return
      const order = planned.order, mode = setup.mode === 'arrive' ? 'arrive' : 'leave'
      const t = timesFor(planned.legs, mode, setup.time, waitLimit)
      const run = await supa.from('pickup_runs').insert({
        group_id: group, driver: uid, dest_name: setup.dest.name, dest_lat: setup.dest.ll[1], dest_lng: setup.dest.ll[0], from_lat: planned.from[1], from_lng: planned.from[0],
        mode, target: iso(setup.time), leave_at: iso(t.leave), arrive_plan: iso(t.arrive), seats: Math.max(setup.seats, order.length), open: false,
        stop_secs: waitLimit, legs: planned.legs, meters: planned.meters, geom: planned.geom,
      }).select().single()
      if (fail('Could not send the plan', run.error) || !run.data) return
      const id = (run.data as RunRow).id
      const stops = await supa.from('pickup_stops').insert(order.map((rider, i) => ({ run_id: id, rider, status: 'in', idx: i, label: person(rider).spot, lat: person(rider).ll![1], lng: person(rider).ll![0], arrive_plan: iso(t.stops[i]) }))).select()
      if (fail('Could not add the pickups', stops.error)) { await supa.from('pickup_runs').delete().eq('id', id); return }
      const raw = get().raw
      rederive({ ...raw, runs: [...raw.runs.filter(r => r.id !== id), run.data as RunRow], stops: [...raw.stops.filter(s => s.run_id !== id), ...(stops.data as StopRow[])] })
      get().showToast(`Sent to ${list(order.map(x => personName(x, '')))}`)
      void post(group, `${me}'s driving to ${setup.dest.name}`, `Leaves ${clock(t.leave)} · ${plural(order.length, 'pickup')}`, { run_id: id })
      const word = whenWord(t.leave).toLowerCase()
      notify(group, order.map((to, k) => ({ to, title: `${me}'s driving ${word}`, body: `${setup.dest!.name}. You're ${ordinal(k + 1)}. Be outside at ${clock(t.stops[k])}.` })))
      for (const rider of order) void supa.from('pickup_asks').delete().eq('group_id', group).eq('user_id', rider).then(() => undefined)
    },
    /** an open drive (D36): leave time, place and seats; friends ask, you approve, each one joins at the end */
    postOpen: async () => {
      const { setup, waitLimit, name: me, uid, group, location: loc, spotLL, groups } = get()
      if (!setup.dest || !uid) return
      set({ planning: true })
      const from = (loc === 'driving' ? await position(4000) : null) ?? spotLL
      if (!from) { set({ planning: false }); get().showToast('Set your pickup spot in You, or allow location, so the app knows where you start'); return }
      const r = await routeFor(from, [], setup.dest.ll)
      const t = timesFor(r.legs, 'leave', setup.time, waitLimit)
      const run = await supa.from('pickup_runs').insert({
        group_id: group, driver: uid, dest_name: setup.dest.name, dest_lat: setup.dest.ll[1], dest_lng: setup.dest.ll[0], from_lat: from[1], from_lng: from[0],
        mode: 'leave', target: iso(setup.time), leave_at: iso(t.leave), arrive_plan: iso(t.arrive), seats: setup.seats, open: true,
        stop_secs: waitLimit, legs: r.legs, meters: r.meters, geom: r.geom,
      }).select().single()
      set({ planning: false })
      if (fail('Could not post the drive', run.error) || !run.data) return
      apply('pickup_runs', run.data)
      set(s => ({ stack: s.stack.filter(l => l.id !== 'setup') }))
      void post(group, `${me}'s driving to ${setup.dest.name}`, `Leaves ${clock(t.leave)} · open, ${plural(setup.seats, 'seat')}`, { run_id: (run.data as RunRow).id })
      notify(group, (groups.find(g => g.id === group)?.members ?? []).map(to => ({ to, title: `${me}'s driving to ${setup.dest!.name}`, body: `Leaves ${clock(t.leave)}. ${plural(setup.seats, 'seat')} open. Ask to join.` })))
    },
    answer: async (id, yes) => {
      const { sim, raw, name: me } = get()
      if (!sim || sim.role !== 'driver') return
      const ask = raw.stops.find(s => s.run_id === sim.id && s.rider === id && s.status === 'asked')
      if (!ask) return
      const closed = joinClosed(sim)
      if (!yes || closed) {
        apply('pickup_stops', ask as unknown as Record<string, unknown>, true)
        await supa.from('pickup_stops').delete().eq('run_id', sim.id).eq('rider', id)
        if (yes && closed) get().showToast(closed === 'full' ? 'The car is full' : "You're past the last stop")
        return
      }
      if (ask.lat == null || ask.lng == null) { get().showToast(`${name(id)} has no pickup spot set`); return }
      const t = await replan(sim.id, ask)
      if (!t) return
      const k = t.stops.length - 1
      void post(sim.group, `${name(id)} joined ${me}'s drive`, `${ordinal(k + 1)} pickup · out at ${clock(t.stops[k])}`, { icon: 'users', run_id: sim.id })
      notify(sim.group, [{ to: id, title: `${me} added you`, body: `You're ${ordinal(k + 1)}. Be outside at ${clock(t.stops[k])}.` }])
    },
    /** ask to join someone else's run (D37: you pick the car) */
    askJoin: async runId => {
      const { sim, others, uid, spotLL, spotLabel, name: me, raw } = get()
      if (!uid) return
      if (sim && sim.status !== 'arrived') { get().showToast("You're already in a run"); return }
      const run = others.find(o => o.id === runId)
      if (!run || joinClosed(run)) return
      if (!spotLL) { get().showToast('Set your pickup spot in You first, so the driver knows where to come'); return }
      const row = { run_id: runId, rider: uid, status: 'asked', idx: 99, label: spotLabel, lat: spotLL[1], lng: spotLL[0] }
      const { data, error } = await supa.from('pickup_stops').upsert(row).select().single()
      if (fail('Could not ask', error) || !data) return
      apply('pickup_stops', data)
      void get().cancelRide()
      const driver = rowOf(raw, runId)?.driver
      if (driver) notify(run.group, [{ to: driver, title: `${me} asks to join`, body: `Adds about ${addCost(run, spotLL)} min to the drive to ${run.plan.destName}.` }])
    },
    startRun: async () => {
      const run = myRun(), { sim, name: me } = get()
      if (!run || !sim || sim.role !== 'driver' || sim.status !== 'scheduled') return
      const { data, error } = await supa.from('pickup_runs').update({ status: 'live', started_at: new Date().toISOString() }).eq('id', run.id).select().single()
      if (fail('Could not start the run', error) || !data) return
      apply('pickup_runs', data)
      const s = get().sim!
      void post(s.group, `${me} left for ${s.plan.destName}`, `${clock(get().now)} · ${plural(s.plan.riders.length, 'pickup')}`, { run_id: s.id })
      notify(s.group, ridersToTell(s, (to, k) => {
        const n = stopsBefore(s, k)
        return { to, title: `${me}'s on the way`, body: `${n === 0 ? "You're first" : `${plural(n, 'stop')} before you`} · ${mins(etaToStop(s, k))} min. Be outside at ${clock(stopTime(s, k))}.` }
      }))
      track()
    },
    /** the car is at the next stop, or at the destination: by the map, or by the driver's tap */
    here: async () => {
      const { sim, name: me } = get()
      if (!sim || sim.role !== 'driver' || sim.status !== 'live') return
      const seg = segments(sim.plan)[sim.seg]
      if (!seg || seg.kind !== 'leg') return
      const at = new Date().toISOString()
      if (seg.i < sim.plan.riders.length) {
        const rider = sim.plan.riders[seg.i]
        apply('pickup_stops', { run_id: sim.id, rider, door_at: at })
        const { error } = await supa.from('pickup_stops').update({ door_at: at }).eq('run_id', sim.id).eq('rider', rider)
        if (fail('Could not save the stop', error)) return
        if (sim.log[seg.i].outside === undefined) notify(sim.group, [{ to: rider, title: `${me}'s outside`, body: 'At your stop.' }])
        return
      }
      const { data, error } = await supa.from('pickup_runs').update({ status: 'arrived', arrived_at: at }).eq('id', sim.id).select().single()
      if (fail('Could not finish the run', error) || !data) return
      apply('pickup_runs', data)
      const abs = sod(at)!, spare = sim.plan.target - abs, byTime = sim.plan.mode === 'arrive'
      const margin = !byTime ? plural(sim.plan.riders.length, 'pickup') : spare >= 0 ? `${off(spare)} to spare` : `${off(spare)} late`
      void post(sim.group, `Arrived at ${sim.plan.destName}`, `${clock(abs)} · ${margin}`, { stop: true, over: byTime && spare < 0, icon: 'flag', run_id: sim.id })
      banner(`Arrived at ${sim.plan.destName}`, `${clock(abs)} · ${margin}.`)
    },
    pickUp: async () => {
      const { sim, name: me } = get()
      if (!sim || sim.role !== 'driver' || sim.status !== 'live') return
      const seg = segments(sim.plan)[sim.seg]
      if (!seg || seg.kind !== 'stop') return
      const rider = sim.plan.riders[seg.i], at = new Date().toISOString()
      apply('pickup_stops', { run_id: sim.id, rider, in_at: at })
      const { error } = await supa.from('pickup_stops').update({ in_at: at }).eq('run_id', sim.id).eq('rider', rider)
      if (fail('Could not save the pickup', error)) return
      const wait = sim.t - (sim.log[seg.i].arrived ?? sim.t)
      void post(sim.group, `${name(rider)}'s in`, wait < 5 ? 'out before the car' : `waited ${mmss(wait)}`, { stop: true, over: wait > sim.plan.stopT, icon: 'check', run_id: sim.id })
      const s = get().sim!
      notify(s.group, ridersToTell(s, (to, k) => {
        if (s.log[k].inAt !== undefined) return null
        const n = stopsBefore(s, k)
        return { to, title: `${name(rider)}'s in`, body: n === 0 ? `You're next · ${mins(etaToStop(s, k))} min. ${me} is on the way.` : `${plural(n, 'stop')} before you · ${mins(etaToStop(s, k))} min.` }
      }))
    },
    nudge: () => {
      const { sim, name: me } = get()
      if (!sim || sim.role !== 'driver') return
      const seg = segments(sim.plan)[sim.seg]
      if (!seg || seg.kind !== 'stop') return
      const rider = sim.plan.riders[seg.i]
      notify(sim.group, [{ to: rider, title: `${me} is waiting outside`, body: `At your stop for ${mmss(sim.t - (sim.log[seg.i].arrived ?? sim.t))}.` }])
      get().showToast(`Nudged ${name(rider)}`)
    },
    imOutside: async () => {
      const { sim, uid } = get()
      if (!sim || !uid) return
      const k = myStop(sim)
      if (k < 0 || sim.log[k].outside !== undefined) return
      apply('pickup_stops', { run_id: sim.id, rider: uid, outside_at: new Date().toISOString() })
      const { error } = await supa.rpc('pickup_outside', { p_run: sim.id })
      fail('Could not tell the driver', error)
    },
    cancelRun: async () => {
      const run = myRun(), { sim, name: me, uid } = get()
      if (!run || !sim || run.driver !== uid) return
      const { error } = await supa.from('pickup_runs').update({ status: 'cancelled' }).eq('id', run.id)
      if (fail('Could not cancel', error)) return
      apply('pickup_runs', { id: run.id }, true)
      get().popTo('tabs')
      void post(sim.group, `${me} cancelled the drive to ${sim.plan.destName}`, clock(get().now), { run_id: run.id })
      notify(sim.group, ridersToTell(sim, to => ({ to, title: `${me} cancelled the drive`, body: `${sim.plan.destName} is off.` })))
    },
    leaveRun: async () => {
      const { sim, uid, name: me, raw } = get()
      if (!sim || !uid || sim.role !== 'rider' || sim.status === 'arrived') return
      const { error } = await supa.from('pickup_stops').delete().eq('run_id', sim.id).eq('rider', uid)
      if (fail('Could not leave the run', error)) return
      const driver = rowOf(raw, sim.id)?.driver
      apply('pickup_stops', { run_id: sim.id, rider: uid }, true)
      get().popTo('tabs')
      if (driver) notify(sim.group, [{ to: driver, title: `${me} left the run`, body: `One fewer pickup on the way to ${sim.plan.destName}.` }])
    },

    dismissBanner: id => set(s => ({ banners: s.banners.filter(b => b.id !== id) })),
    showToast: t => { set({ toast: t }); setTimeout(() => { if (get().toast === t) set({ toast: null }) }, 3200) },
    reactTo: (_g, id, r) => {
      const { uid, raw } = get()
      if (!uid) return
      const mine = raw.reacts.find(x => x.message_id === id && x.user_id === uid)
      if (mine?.r === r) {
        apply('pickup_reactions', { message_id: id, user_id: uid }, true)
        void supa.from('pickup_reactions').delete().eq('message_id', id).eq('user_id', uid).then(() => undefined)
      } else {
        apply('pickup_reactions', { message_id: id, user_id: uid, r })
        void supa.from('pickup_reactions').upsert({ message_id: id, user_id: uid, r }).then(() => undefined)
      }
    },
    /** typed chat (D34) */
    sendMessage: async text => {
      const t = text.trim().slice(0, 500), { uid, group } = get()
      if (!t || !uid || !group) return
      set({ day: null })
      const { data, error } = await supa.from('pickup_messages').insert({ group_id: group, who: uid, kind: 'msg', text: t }).select().single()
      if (!fail('Could not send', error) && data) apply('pickup_messages', data)
    },
    setGroup: id => { ls.set('group', id); set({ group: id, day: null }); rederive() },

    /** once a second or so: move the clock, and say the things that depend on it */
    tick: () => {
      const s = get()
      if (!s.uid || s.boot !== 'ready') return
      const now = nowSod(), was = s.sim
      const live = deriveLive(s.raw, s.uid, s.group, now)
      set({ now, ...live })
      track()
      const sim = live.sim
      if (!sim) return
      if (was && was.id === sim.id && was.status === 'live' && sim.status === 'arrived' && fire(`${sim.id}-done`)) {
        const top = get().stack[get().stack.length - 1].id
        if (['driver', 'rider', 'splits'].includes(top)) set(st => ({ stack: [...st.stack, layer('arrived', 'fade')] }))
      }
      if (sim.status === 'arrived') return
      if (sim.role === 'rider') {
        const k = myStop(sim), log = sim.log[k]
        const left = sim.status === 'live' ? etaToStop(sim, k) : sim.plan.stops[k].arrive - now
        if (log && log.outside === undefined && log.arrived === undefined && left <= 15 * 60 && left > 3 * 60 && fire(`${sim.id}-nudge`))
          banner('Start getting ready', `${name(sim.plan.driver)} picks you up in ${mins(left)} min.`, sim.id)
      } else if (sim.role === 'driver' && sim.status === 'scheduled' && now >= sim.plan.leave && now - sim.plan.leave < 600 && fire(`${sim.id}-leave`)) {
        banner('Time to leave', sim.plan.riders.length ? `${name(sim.plan.riders[0])}'s time is ${clock(sim.plan.stops[0].arrive)}. Tap Start the run.` : 'Tap Start the run.', sim.id)
      }
    },
  }
})
