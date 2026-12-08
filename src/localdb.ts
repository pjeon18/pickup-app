// Development only (?local): a stand-in for Supabase that keeps the tables in this browser's localStorage and
// passes changes between tabs, so two tabs behave like two phones. It implements only the calls the app makes.
// Access rules are not simulated here; supabase/test/run.mjs checks those against real Postgres.
type Row = Record<string, unknown>
type Db = Record<string, Row[]>
const KEY = 'pickup-local-db'
const read = (): Db => { try { return JSON.parse(localStorage.getItem(KEY) ?? '{}') } catch { return {} } }
const write = (db: Db) => localStorage.setItem(KEY, JSON.stringify(db))
const KEYS: Record<string, string[]> = {
  pickup_people: ['user_id'], pickup_groups: ['id'], pickup_members: ['group_id', 'user_id'], pickup_runs: ['id'], pickup_stops: ['run_id', 'rider'],
  pickup_cars: ['run_id'], pickup_messages: ['id'], pickup_reactions: ['message_id', 'user_id'], pickup_asks: ['group_id', 'user_id'], pickup_push: ['endpoint'],
}
const DEFAULTS: Record<string, () => Row> = {
  pickup_people: () => ({ spot_label: null, spot_lat: null, spot_lng: null, wait_secs: 60 }),
  pickup_runs: () => ({ status: 'scheduled', started_at: null, arrived_at: null, seats: 4, open: false }),
  pickup_stops: () => ({ status: 'in', idx: 0, arrive_plan: null, door_at: null, outside_at: null, in_at: null }),
  pickup_messages: () => ({ kind: 'msg', meta: '', icon: null, stop: false, over: false, run_id: null }),
}
const now = () => new Date().toISOString()
const uid = () => sessionStorage.getItem('pickup-local-uid')

type Handler = (p: { eventType: string; new: Row; old: Row }) => void
const handlers: Record<string, Handler[]> = {}
const bus = new BroadcastChannel('pickup-local')
const deliver = (table: string, eventType: string, row: Row) => setTimeout(() => (handlers[table] ?? []).forEach(h => h({ eventType, new: eventType === 'DELETE' ? {} : row, old: eventType === 'DELETE' ? row : {} })), 30)
bus.onmessage = e => deliver(e.data.table, e.data.eventType, e.data.row)
const emit = (table: string, eventType: string, row: Row) => { deliver(table, eventType, row); bus.postMessage({ table, eventType, row }) }

class Query {
  private action: 'select' | 'insert' | 'update' | 'upsert' | 'delete' = 'select'
  private payload: Row[] = []
  private tests: ((r: Row) => boolean)[] = []
  private sort?: { k: string; asc: boolean }
  private max?: number
  private one = false
  constructor(private table: string) {}
  select() { return this }
  insert(rows: Row | Row[]) { this.action = 'insert'; this.payload = Array.isArray(rows) ? rows : [rows]; return this }
  upsert(rows: Row | Row[]) { this.action = 'upsert'; this.payload = Array.isArray(rows) ? rows : [rows]; return this }
  update(patch: Row) { this.action = 'update'; this.payload = [patch]; return this }
  delete() { this.action = 'delete'; return this }
  eq(k: string, v: unknown) { this.tests.push(r => r[k] === v); return this }
  neq(k: string, v: unknown) { this.tests.push(r => r[k] !== v); return this }
  gte(k: string, v: string) { this.tests.push(r => String(r[k]) >= v); return this }
  in(k: string, vs: unknown[]) { this.tests.push(r => vs.includes(r[k])); return this }
  order(k: string, o?: { ascending?: boolean }) { this.sort = { k, asc: o?.ascending !== false }; return this }
  limit(n: number) { this.max = n; return this }
  single() { this.one = true; return this }
  then<T>(res: (v: { data: unknown; error: null | { message: string } }) => T) { return Promise.resolve(this.run()).then(res) }
  private run() {
    const db = read(), t = this.table, key = KEYS[t]
    const rows = db[t] ??= []
    const match = (r: Row) => this.tests.every(f => f(r))
    let out: Row[] = []
    if (this.action === 'select') {
      out = rows.filter(match)
      if (this.sort) { const { k, asc } = this.sort; out.sort((a, b) => String(a[k]).localeCompare(String(b[k])) * (asc ? 1 : -1)) }
      if (this.max) out = out.slice(0, this.max)
    } else if (this.action === 'insert' || this.action === 'upsert') {
      for (const p of this.payload) {
        const full: Row = { ...(DEFAULTS[t]?.() ?? {}), ...(key.length === 1 && key[0] === 'id' ? { id: crypto.randomUUID() } : {}), created_at: now(), ...(t === 'pickup_members' ? { joined_at: now() } : {}), ...p }
        const i = rows.findIndex(r => key.every(k => r[k] === full[k]))
        if (i >= 0) { rows[i] = { ...rows[i], ...p }; out.push(rows[i]); emit(t, 'UPDATE', rows[i]) }
        else { rows.push(full); out.push(full); emit(t, 'INSERT', full) }
      }
    } else if (this.action === 'update') {
      for (const r of rows) if (match(r)) { Object.assign(r, this.payload[0]); out.push(r); emit(t, 'UPDATE', r) }
    } else {
      db[t] = rows.filter(r => { if (!match(r)) return true; out.push(r); emit(t, 'DELETE', r); return false })
    }
    write(db)
    return { data: this.one ? (out[0] ?? null) : out, error: null }
  }
}

function rpc(name: string, a: Record<string, string>) {
  const db = read(), me = uid()
  const groups = db.pickup_groups ??= [], members = db.pickup_members ??= []
  let data: unknown = null
  if (name === 'pickup_create_group') {
    const code = Array.from({ length: 6 }, () => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 31)]).join('')
    const g = { id: crypto.randomUUID(), name: a.p_name, code, created_by: me, created_at: now() }
    const m = { group_id: g.id, user_id: me, joined_at: now() }
    groups.push(g); members.push(m); data = g
    emit('pickup_groups', 'INSERT', g); emit('pickup_members', 'INSERT', m)
  } else if (name === 'pickup_peek' || name === 'pickup_join') {
    const g = groups.find(x => x.code === a.p_code.toUpperCase().trim())
    if (g && name === 'pickup_peek') {
      const ms = members.filter(m => m.group_id === g.id)
      data = { id: g.id, name: g.name, count: ms.length, names: ms.map(m => (db.pickup_people ?? []).find(p => p.user_id === m.user_id)?.name).filter(Boolean) }
    } else if (g) {
      if (!members.some(m => m.group_id === g.id && m.user_id === me)) { const m = { group_id: g.id, user_id: me, joined_at: now() }; members.push(m); emit('pickup_members', 'INSERT', m) }
      data = g.id
    }
  } else if (name === 'pickup_outside') {
    const s = (db.pickup_stops ?? []).find(x => x.run_id === a.p_run && x.rider === me)
    if (s && !s.outside_at) { s.outside_at = now(); emit('pickup_stops', 'UPDATE', s) }
  }
  write(db)
  return Promise.resolve({ data, error: null })
}

export function localClient() {
  const channel = () => {
    const ch = {
      on: (_e: string, f: { table: string }, h: Handler) => { (handlers[f.table] ??= []).push(h); return ch },
      subscribe: (cb: (s: string) => void) => { setTimeout(() => cb('SUBSCRIBED'), 20); return ch },
    }
    return ch
  }
  return {
    from: (t: string) => new Query(t),
    rpc,
    channel,
    removeChannel: async () => { for (const k of Object.keys(handlers)) delete handlers[k] },
    auth: {
      getSession: async () => ({ data: { session: uid() ? { user: { id: uid() } } : null } }),
      signInAnonymously: async () => { const id = crypto.randomUUID(); sessionStorage.setItem('pickup-local-uid', id); return { data: { user: { id } }, error: null } },
    },
    functions: { invoke: async (_n: string, o: { body: unknown }) => { console.info('[local push]', JSON.stringify(o.body)); return { data: { sent: 0 }, error: null } } },
  }
}
