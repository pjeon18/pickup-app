// The online half: accounts, the database and live updates, on the same Supabase project as Studdy and the island.
// Pick Up keeps its own sign-in (storage key pickup-auth), so it never shares a session with the other apps
// on the same web address.
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { localClient } from './localdb'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined
const turnstileSiteKey = import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined
export const vapidKey = import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined

/** development only: ?local runs the whole app against a database kept in this browser, where each tab is a different person */
export const local = import.meta.env.DEV && new URLSearchParams(location.search).has('local')
export const configured = local || !!(url && anonKey)
export const supa: SupabaseClient = local ? localClient() as unknown as SupabaseClient : createClient(url ?? 'http://localhost', anonKey ?? 'x', {
  auth: { storageKey: 'pickup-auth', persistSession: true, autoRefreshToken: true },
})

// ---------- rows ----------
export interface PersonRow { user_id: string; name: string; spot_label: string | null; spot_lat: number | null; spot_lng: number | null; wait_secs: number }
export interface GroupRow { id: string; name: string; code: string; created_by: string; created_at: string }
export interface MemberRow { group_id: string; user_id: string; joined_at: string }
export interface RunRow {
  id: string; group_id: string; driver: string; dest_name: string; dest_lat: number; dest_lng: number; from_lat: number; from_lng: number
  mode: 'arrive' | 'leave'; target: string; leave_at: string; arrive_plan: string; seats: number; open: boolean
  status: 'scheduled' | 'live' | 'arrived' | 'cancelled'; stop_secs: number; legs: number[]; meters: number; geom: [number, number][] | null
  started_at: string | null; arrived_at: string | null; created_at: string
}
export interface StopRow {
  run_id: string; rider: string; status: 'in' | 'asked'; idx: number; label: string | null; lat: number | null; lng: number | null
  arrive_plan: string | null; door_at: string | null; outside_at: string | null; in_at: string | null; created_at: string
}
export interface CarRow { run_id: string; lat: number; lng: number; at: string }
export interface MsgRow {
  id: string; group_id: string; who: string; kind: 'msg' | 'status'; text: string; meta: string
  icon: 'car' | 'check' | 'flag' | 'users' | 'pin' | null; stop: boolean; over: boolean; run_id: string | null; created_at: string
}
export interface ReactRow { message_id: string; user_id: string; r: 'up' | 'down' }
export interface AskRow { group_id: string; user_id: string; created_at: string }

export interface Raw {
  people: PersonRow[]; groups: GroupRow[]; members: MemberRow[]; runs: RunRow[]; stops: StopRow[]
  cars: CarRow[]; msgs: MsgRow[]; reacts: ReactRow[]; asks: AskRow[]
}
export const emptyRaw = (): Raw => ({ people: [], groups: [], members: [], runs: [], stops: [], cars: [], msgs: [], reacts: [], asks: [] })

/** each table, the Raw list it fills, and the columns that identify a row */
export const TABLES: Record<string, { list: keyof Raw; key: string[] }> = {
  pickup_people: { list: 'people', key: ['user_id'] },
  pickup_groups: { list: 'groups', key: ['id'] },
  pickup_members: { list: 'members', key: ['group_id', 'user_id'] },
  pickup_runs: { list: 'runs', key: ['id'] },
  pickup_stops: { list: 'stops', key: ['run_id', 'rider'] },
  pickup_cars: { list: 'cars', key: ['run_id'] },
  pickup_messages: { list: 'msgs', key: ['id'] },
  pickup_reactions: { list: 'reacts', key: ['message_id', 'user_id'] },
  pickup_asks: { list: 'asks', key: ['group_id', 'user_id'] },
}

const missing = (e: { code?: string; message?: string } | null) =>
  !!e && (e.code === '42883' || e.code === '42P01' || e.code === 'PGRST202' || e.code === 'PGRST205' || /does not exist|Could not find/i.test(e.message ?? ''))

// ---------- Turnstile (this project asks for a captcha on every sign-in) ----------
declare global {
  interface Window { turnstile?: { render: (el: HTMLElement, o: Record<string, unknown>) => string; remove: (id: string) => void } }
}
let captchaError = ''
async function captcha(): Promise<string | undefined> {
  captchaError = ''
  if (!turnstileSiteKey) return undefined
  if (!window.turnstile) {
    await new Promise<void>(res => {
      const s = document.createElement('script')
      s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
      s.async = true; s.onload = () => res(); s.onerror = () => res()
      document.head.append(s)
    })
  }
  if (!window.turnstile) return undefined
  return new Promise(resolve => {
    const el = document.createElement('div')
    el.style.cssText = 'position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:500'
    document.body.append(el)
    let id: string | undefined, done = false
    const finish = (t?: string) => {
      if (done) return
      done = true; resolve(t)
      try { if (id) window.turnstile!.remove(id) } catch { /* already gone */ }
      el.remove()
    }
    try {
      id = window.turnstile!.render(el, {
        sitekey: turnstileSiteKey, appearance: 'interaction-only',
        callback: (t: string) => finish(t),
        'error-callback': (code?: string) => { captchaError = String(code ?? 'unknown'); finish(undefined) },
        'expired-callback': () => finish(undefined),
      })
      setTimeout(() => finish(undefined), 25000)
    } catch { finish(undefined) }
  })
}

// ---------- account ----------
export async function currentUser(): Promise<string | null> {
  if (!configured) return null
  const { data } = await supa.auth.getSession()
  return data.session?.user.id ?? null
}

/** Make an account for this phone. No email or number: the account lives on the phone. Returns the user id, or a sentence saying why not. */
export async function signIn(): Promise<{ uid?: string; error?: string }> {
  if (!configured) return { error: 'The online service is not set up in this build.' }
  const have = await currentUser()
  if (have) return { uid: have }
  for (let attempt = 0; attempt < 2; attempt++) {
    const captchaToken = local ? undefined : await captcha()
    const { data, error } = await supa.auth.signInAnonymously({ options: { captchaToken } })
    if (!error && data.user) return { uid: data.user.id }
    if (attempt === 1 || !turnstileSiteKey) {
      if (captchaError.startsWith('1102')) return { error: 'Sign-in is blocked on this web address for now. It needs a setting changed on our side.' }
      return { error: `Could not start your account: ${error?.message ?? 'no answer from the server'}` }
    }
  }
  return { error: 'Could not start your account.' }
}

// ---------- data ----------
const SINCE = () => new Date(Date.now() - 120 * 86400000).toISOString()

/** everything this person can see. 'schema' means pickup.sql has not been run on the project yet. */
export async function loadAll(): Promise<{ raw?: Raw; error?: 'schema' | string }> {
  const [people, groups, members, runs, msgs, asks] = await Promise.all([
    supa.from('pickup_people').select('*'),
    supa.from('pickup_groups').select('*'),
    supa.from('pickup_members').select('*'),
    supa.from('pickup_runs').select('*').gte('created_at', SINCE()).neq('status', 'cancelled').order('created_at'),
    supa.from('pickup_messages').select('*').order('created_at', { ascending: false }).limit(600),
    supa.from('pickup_asks').select('*'),
  ])
  const first = [people, groups, members, runs, msgs, asks].find(r => r.error)
  if (first?.error) return { error: missing(first.error) ? 'schema' : first.error.message }
  const runIds = (runs.data as RunRow[]).map(r => r.id), msgIds = (msgs.data as MsgRow[]).map(m => m.id)
  const [stops, cars, reacts] = await Promise.all([
    runIds.length ? supa.from('pickup_stops').select('*').in('run_id', runIds) : Promise.resolve({ data: [], error: null }),
    runIds.length ? supa.from('pickup_cars').select('*').in('run_id', runIds.slice(-40)) : Promise.resolve({ data: [], error: null }),
    msgIds.length ? supa.from('pickup_reactions').select('*').in('message_id', msgIds) : Promise.resolve({ data: [], error: null }),
  ])
  return {
    raw: {
      people: people.data as PersonRow[], groups: groups.data as GroupRow[], members: members.data as MemberRow[],
      runs: runs.data as RunRow[], stops: (stops.data ?? []) as StopRow[], cars: (cars.data ?? []) as CarRow[],
      msgs: (msgs.data as MsgRow[]).reverse(), reacts: (reacts.data ?? []) as ReactRow[], asks: asks.data as AskRow[],
    },
  }
}

export type Change = { table: string; type: 'INSERT' | 'UPDATE' | 'DELETE'; row: Record<string, unknown>; old: Record<string, unknown> }
let channel: ReturnType<SupabaseClient['channel']> | null = null
/** live changes to every Pick Up table this person may read; `onState` hears when the connection drops or returns */
export function subscribe(onChange: (c: Change) => void, onState: (up: boolean) => void) {
  if (channel) void supa.removeChannel(channel)
  let ch = supa.channel('pickup-db')
  for (const table of Object.keys(TABLES)) {
    ch = ch.on('postgres_changes' as never, { event: '*', schema: 'public', table } as never,
      (p: { eventType: Change['type']; new: Record<string, unknown>; old: Record<string, unknown> }) => onChange({ table, type: p.eventType, row: p.new ?? {}, old: p.old ?? {} }))
  }
  channel = ch.subscribe(status => onState(status === 'SUBSCRIBED'))
}

// ---------- push ----------
export interface Note { to: string; title: string; body: string }
/** send notifications to people in a group. Quietly does nothing when the push function is not deployed. */
export function notify(group_id: string, notes: Note[]) {
  if (!notes.length) return
  void supa.functions.invoke('pickup-push', { body: { group_id, notes } }).catch(() => undefined)
}

const b64 = (s: string) => Uint8Array.from(atob((s + '='.repeat((4 - s.length % 4) % 4)).replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))
/** what stands between this phone and notifications, or '' when they can be turned on */
export function pushBlocker(): string {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window))
    return /iPhone|iPad/.test(navigator.userAgent) ? 'Add Pick Up to your Home Screen first. On iPhone, notifications only work from there.' : 'This browser does not support notifications.'
  if (!vapidKey) return 'Notifications are not switched on for this build yet.'
  if (Notification.permission === 'denied') return 'Notifications are turned off for Pick Up in your phone settings.'
  return ''
}
/** ask for permission and register this phone. Returns '' when it worked, otherwise why not. */
export async function enablePush(uid: string): Promise<string> {
  const block = pushBlocker()
  if (block) return block
  try {
    const perm = await Notification.requestPermission()
    if (perm !== 'granted') return 'Notifications were not allowed.'
    const reg = await navigator.serviceWorker.ready
    const sub = await reg.pushManager.getSubscription() ?? await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(vapidKey!) })
    const j = sub.toJSON()
    const { error } = await supa.from('pickup_push').upsert({ endpoint: sub.endpoint, user_id: uid, p256dh: j.keys?.p256dh ?? '', auth: j.keys?.auth ?? '' })
    return error ? `Could not save this phone: ${error.message}` : ''
  } catch (e) { return `Could not turn on notifications: ${(e as Error).message}` }
}
export async function disablePush() {
  try {
    const reg = await navigator.serviceWorker?.ready
    const sub = await reg?.pushManager.getSubscription()
    if (!sub) return
    await supa.from('pickup_push').delete().eq('endpoint', sub.endpoint)
    await sub.unsubscribe()
  } catch { /* nothing to undo */ }
}
export async function pushIsOn() {
  try {
    if (!('serviceWorker' in navigator) || !('PushManager' in window) || Notification.permission !== 'granted') return false
    const reg = await navigator.serviceWorker.getRegistration()
    return !!(await reg?.pushManager.getSubscription())
  } catch { return false }
}
