import { AnimatePresence, LayoutGroup, animate, motion, useMotionValue } from 'framer-motion'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useApp, myStop, person, personName, activeCars, addCost, MAX_CARS, type Stat, type Tab } from '../store'
import { arrive, spring } from '../lib/motion'
import { clock, mins, mmss, ordinal } from '../lib/format'
import { eta, etaToStop, stopTime, joinClosed, ridersIn, seatsLeft, segments, stopsBefore, type Sim } from '../lib/run'
import { longDay, thisWeek, todayKey, whenWord } from '../lib/time'
import { shareInvite } from '../share'
import { ChatThread } from '../ChatThread'
import { RunMap } from '../RunMap'
import { Avatar, Icon, Press, Ring, Roll, StatusBar, TabBar } from '../ui'

const ORDER: Tab[] = ['group', 'stats', 'you']
const slide = { type: 'spring' as const, stiffness: 360, damping: 40 }  // the nav spring, for a raw motion value

/** Group, Stats and You side by side: tap the tab bar or swipe between them (D35). */
export default function Tabs() {
  const { tab, setTab } = useApp()
  const wrap = useRef<HTMLDivElement>(null)
  const [w, setW] = useState(0)
  const x = useMotionValue(0)
  const moved = useRef(false), placed = useRef(false)
  const idx = ORDER.indexOf(tab)
  const at = useRef(idx); at.current = idx
  // trackpad: a two-finger sideways swipe moves the pages with you, then locks onto one
  const wheel = useRef({ on: false, from: 0, done: false, quiet: 0 as ReturnType<typeof setTimeout> | 0 })
  const go = (n: number) => { n = Math.max(0, Math.min(2, n)); if (n !== at.current) setTab(ORDER[n]); else animate(x, -n * w, slide) }
  const onWheel = (e: React.WheelEvent) => {
    if (!w || Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return
    const s = wheel.current
    if (!s.on) { s.on = true; s.done = false; s.from = at.current; x.stop() }
    if (!s.done) {
      const lo = -(s.from + 1) * w, hi = -(s.from - 1) * w
      x.set(Math.max(Math.max(lo, -2 * w - w * 0.08), Math.min(Math.min(hi, w * 0.08), x.get() - e.deltaX)))
      const d = x.get() + s.from * w
      if (Math.abs(d) > w * 0.3) { s.done = true; go(s.from + (d < 0 ? 1 : -1)) }   // far enough: commit, ignore the rest of the flick
    }
    if (s.quiet) clearTimeout(s.quiet)
    s.quiet = setTimeout(() => {
      s.on = false
      if (!s.done) { const d = x.get() + s.from * w; go(s.from + (d < -w * 0.2 ? 1 : d > w * 0.2 ? -1 : 0)) }
    }, 120)
  }
  useLayoutEffect(() => {
    const el = wrap.current!
    const ro = new ResizeObserver(() => setW(el.clientWidth))
    ro.observe(el); setW(el.clientWidth)
    return () => ro.disconnect()
  }, [])
  useEffect(() => {
    if (!w) return
    if (!placed.current) { placed.current = true; x.set(-idx * w); return }
    const c = animate(x, -idx * w, slide)
    return () => c.stop()
  }, [idx, w, x])
  return (
    <div className="layer" ref={wrap} onWheel={onWheel}>
      <motion.div className="track" style={{ x, width: w * 3 }} drag="x" dragDirectionLock dragMomentum={false} dragElastic={0.14}
        dragConstraints={{ left: -2 * w, right: 0 }}
        onDragStart={() => { moved.current = true }}
        onDragEnd={(_, info) => {
          setTimeout(() => { moved.current = false }, 60)
          const d = info.offset.x + info.velocity.x * 0.25
          go(idx + (d < -w * 0.2 ? 1 : d > w * 0.2 ? -1 : 0))
        }}
        onClickCapture={e => { if (moved.current) { e.stopPropagation(); e.preventDefault() } }}>
        <div className="pane" style={{ width: w }}><div className="scroll"><StatusBar /><div className="col" style={{ gap: 16, padding: '4px 20px 150px' }}><Home /></div></div></div>
        <div className="pane" style={{ width: w }}><div className="scroll"><Stats /></div></div>
        <div className="pane" style={{ width: w }}><div className="scroll"><StatusBar /><div className="col" style={{ gap: 16, padding: '4px 20px 150px' }}><You /></div></div></div>
      </motion.div>
      <TabBar />
    </div>
  )
}

// ---------------- Group ----------------

function Home() {
  const { name, sim, request, groups, group, push, day, set, chat, composing, past, asks } = useApp()
  const g = groups.find(x => x.id === group)
  const end = useRef<HTMLDivElement>(null)
  const count = (chat[group] ?? []).length
  // keep the newest message in view while typing
  useEffect(() => {
    if (!composing) return
    const sc = end.current?.closest('.scroll')
    sc?.scrollTo({ top: sc.scrollHeight, behavior: 'smooth' })
  }, [count, composing])
  if (!g) return <NoGroup />
  const mine = !!sim && sim.group === g.id
  const ranToday = mine && sim?.status === 'arrived'
  const today = todayKey()
  return (
    <>
      <div className="between" style={{ padding: '0 4px', minHeight: 52 }}>
        <Press className="row" style={{ gap: 6, color: 'var(--ink)', minWidth: 0 }} onClick={() => push('groups')} aria-label="Switch group">
          <h1 className="title" style={{ fontSize: 28, whiteSpace: 'nowrap', textAlign: 'left', overflow: 'hidden', textOverflow: 'ellipsis' }}>{g.name}</h1>
          <span style={{ opacity: 0.6, marginTop: 4 }}><Icon n="down" size={20} sw={2.2} /></span>
        </Press>
        <Press className="avs" onClick={() => shareInvite(g)} aria-label="Invite friends to this group">
          {g.members.slice(0, 3).map(m => <Avatar key={m} initial={person(m).initial} />)}
          {g.members.length > 3 && <Avatar initial={`+${g.members.length - 3}`} />}
          <Avatar initial={name.slice(0, 1).toUpperCase() || 'Y'} me />
        </Press>
      </div>
      <div className="wk">
        {thisWeek().map(([d, n, key]) => {
          const isToday = key === today, fut = key > today, sel = (day ?? today) === key
          return (
            <Press key={key} className={'wd' + (sel ? ' sel' : '')} disabled={fut} onClick={() => set({ day: isToday ? null : key })} aria-pressed={sel} aria-label={isToday ? 'Today' : longDay(key)}>
              {sel && <motion.span layoutId="wk-sel" className="wk-sel" transition={spring.nav} />}
              <span style={{ position: 'relative' }}>{d}</span>
              {isToday
                ? <span style={{ position: 'relative', width: 38, height: 38 }}>
                    <Ring size={38} stroke={2.5} value={ranToday || past[key] ? 1 : mine ? 0.35 : 0} color={sel ? '#fff' : undefined} track={sel ? 'rgba(255,255,255,.28)' : '#E4E4E7'} />
                    <b style={{ position: 'absolute', inset: 0, border: 0 }}>{n}</b>
                  </span>
                : <b className={fut ? 'fut' : past[key] ? 'run' : ''}>{n}</b>}
            </Press>
          )
        })}
      </div>
      <AnimatePresence mode="wait" initial={false}>
        {day
          ? <DayCard key={day} day={day} />
          : <motion.div key="today" className="col" style={{ gap: 16 }} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }}>
              {g.members.length === 0 && <InviteCard />}
              {(mine || request) && <TonightCard />}
              {((!mine && !request) || ranToday) && <RideBoard />}
              {asks.map(id => <AskCard key={id} id={id} />)}
              <CarsOut />
            </motion.div>}
      </AnimatePresence>
      <section className="chat-block">
        <h2>{day ? `${longDay(day).split(',')[0]}'s chat` : 'Group chat'}</h2>
        <ChatThread group={g.id} day={day} />
      </section>
      <div ref={end} />
    </>
  )
}

/** signed in, but not in a group yet */
function NoGroup() {
  const push = useApp(s => s.push)
  return (
    <>
      <div className="between" style={{ padding: '0 4px', minHeight: 52 }}><h1 className="title" style={{ fontSize: 28 }}>Pick Up</h1></div>
      <div className="cd pad col" style={{ gap: 6 }}>
        <span className="h2">You are not in a group yet</span>
        <p className="lbl" style={{ fontWeight: 400, lineHeight: 1.45 }}>A group is the friends you ride with. Start one and send them the invite link, or open a link a friend sent you.</p>
        <Press className="btn" style={{ marginTop: 14 }} onClick={() => push('groups')}>Start or join a group</Press>
      </div>
    </>
  )
}

/** a new group has only you in it: the next step is the invite link */
function InviteCard() {
  const { groups, group } = useApp()
  const g = groups.find(x => x.id === group)!
  return (
    <motion.div className="cd pad col" style={{ gap: 6 }} {...arrive}>
      <span className="h2">Invite your friends</span>
      <p className="lbl" style={{ fontWeight: 400, lineHeight: 1.45 }}>Only you are in {g.name} so far. Send the link; each friend opens it and adds Pick Up to their Home Screen.</p>
      <div className="between" style={{ marginTop: 12 }}>
        <span className="tnum" style={{ fontSize: 26, fontWeight: 600, letterSpacing: '.08em' }}>{g.code}</span>
        <Press className="join" onClick={() => shareInvite(g)}>Share the link</Press>
      </div>
    </motion.div>
  )
}

/** a friend asked the group for a ride */
function AskCard({ id }: { id: string }) {
  const { openSetup, sim } = useApp()
  const p = person(id), busy = !!sim && sim.status !== 'arrived'
  return (
    <motion.div className="cd pad row" style={{ gap: 14 }} {...arrive}>
      <Avatar initial={p.initial} lg />
      <div className="grow" style={{ minWidth: 0 }}>
        <b style={{ fontSize: 17 }}>{p.name} needs a ride</b>
        <div className="lbl" style={{ fontWeight: 400 }}>{p.spot ? `From ${p.spot}` : 'No pickup spot set yet'}</div>
      </div>
      {!busy && p.ll && <Press className="join" onClick={() => openSetup({ riders: [id] })}>I'll drive</Press>}
    </motion.div>
  )
}

/** a past day: who drove where, and the arrival and margin only (D19) */
function DayCard({ day }: { day: string }) {
  const name = useApp(s => s.name)
  const runs = useApp(s => s.past)[day] ?? []
  return (
    <motion.div className="cd pad col" style={{ gap: 6 }} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={spring.sheet}>
      <span className="lbl">{longDay(day)}</span>
      {runs.length === 0 && <span className="h2" style={{ color: 'var(--ink-3)' }}>No runs</span>}
      {runs.map((r, i) => (
        <div key={i} className="col" style={{ gap: 2 }}>
          <span className="h2">{personName(r.driver, name)} drove to {r.dest}</span>
          <div className="between" style={{ marginTop: 10 }}>
            <div><span className="tnum" style={{ fontSize: 44, fontWeight: 600, letterSpacing: '-.04em', lineHeight: 1 }}>{r.arrived}</span><span className="ot" style={{ fontSize: 17 }}>arrived</span></div>
            <span className={'pill' + (r.late ? ' late-pill' : '')} style={{ height: 30 }}>{r.margin}</span>
          </div>
          <span className="lbl" style={{ fontWeight: 400, marginTop: 6 }}>{r.pickups} pickup{r.pickups === 1 ? '' : 's'}</span>
        </div>
      ))}
    </motion.div>
  )
}

function RideBoard() {
  const { askRide, openSetup, others, showToast } = useApp()
  const full = others.filter(o => o.status !== 'arrived').length >= MAX_CARS
  return (
    <motion.div className="row" style={{ gap: 12, alignItems: 'stretch' }} {...arrive}>
      <Press className="cd pad grow flare on-a" style={{ textAlign: 'left', display: 'flex', flexDirection: 'column', gap: 4, color: '#fff' }} onClick={askRide}>
        <span className="ib on"><Icon n="pin" /></span>
        <b style={{ fontSize: 17 }}>Need a ride</b><span className="lbl" style={{ fontWeight: 400, color: 'inherit', opacity: 0.75 }}>Ask the group</span>
      </Press>
      <Press className="cd pad grow" style={{ textAlign: 'left', display: 'flex', flexDirection: 'column', gap: 4, background: '#EEF1FF', opacity: full ? 0.55 : 1 }}
        onClick={() => full ? showToast(`${MAX_CARS} cars are already out`) : openSetup()}>
        <span className="ib"><Icon n="car" /></span>
        <b style={{ fontSize: 17 }}>I'm driving</b><span className="lbl" style={{ fontWeight: 400 }}>{full ? `${MAX_CARS} cars out` : 'Offer seats'}</span>
      </Press>
    </motion.div>
  )
}

function Dots({ color = 'var(--a)' }: { color?: string }) {
  return (
    <span className="row" style={{ gap: 5 }}>
      {[0, 1, 2].map(i => <motion.i key={i} style={{ width: 7, height: 7, borderRadius: 4, background: color, display: 'block' }}
        animate={{ opacity: [0.25, 1, 0.25] }} transition={{ duration: 1.2, repeat: Infinity, delay: i * 0.18 }} />)}
    </span>
  )
}

const where = (sim: Sim) => `${sim.plan.destName} ${sim.plan.mode === 'arrive' ? `by ${clock(sim.plan.target)}` : `· leaves ${clock(sim.plan.leave)}`}`

function TonightCard() {
  const { sim, request, name, cancelRide, push, startRun } = useApp()
  const ref = useRef<HTMLDivElement>(null)
  if (request) return (
    <motion.div className="cd pad col" style={{ gap: 4 }} {...arrive}>
      <span className="lbl">Your ask is in the group chat</span>
      <span className="h2">Asking the group for a ride</span>
      <div className="between" style={{ marginTop: 14 }}>
        <span className="row" style={{ gap: 10, fontSize: 15, color: 'var(--ink-2)' }}><Dots />Waiting for a driver</span>
        <Press className="btn quiet" style={{ width: 'auto', padding: '0 4px' }} onClick={cancelRide}>Cancel</Press>
      </div>
    </motion.div>
  )
  if (!sim || sim.status === 'arrived') return null
  const live = sim.status === 'live'
  const word = whenWord(sim.plan.leave)
  const driver = personName(sim.plan.driver, name)
  const n = sim.plan.riders.length
  const open = (from?: Element | null) => {
    const el = from?.closest('[data-runcard]') ?? ref.current ?? document.querySelector('[data-runcard]')
    const sc = document.querySelector('.screen')!.getBoundingClientRect(), r = el!.getBoundingClientRect()
    push(sim.role === 'rider' ? 'rider' : 'driver', 'expand', { t: r.top - sc.top, l: r.left - sc.left, r: sc.right - r.right, b: sc.bottom - r.bottom })
  }
  let label = '', big = '', ot = '', foot = ''
  if (sim.role === 'rider') {
    const k = myStop(sim)
    label = live ? `Live · ${driver}'s run` : `${word} · ${driver}'s driving`
    if (sim.log[k].inAt !== undefined) { big = clock(eta(sim)); ot = 'ETA'; foot = 'In the car' }
    else if (sim.log[k].arrived !== undefined) { big = 'Here'; ot = 'outside now'; foot = sim.log[k].outside !== undefined ? `${driver} is at your stop` : `${driver} is waiting at your stop` }
    else { big = clock(stopTime(sim, k)); ot = 'be outside'; const b = stopsBefore(sim, k); foot = live ? (b === 0 ? `You're next · ${mins(etaToStop(sim, k))} min` : `${b} stop${b > 1 ? 's' : ''} before you · ${mins(etaToStop(sim, k))} min`) : `${driver} leaves at ${clock(sim.plan.leave)} · you're ${ordinal(k + 1)}` }
  } else {
    label = live ? `Live · your ${sim.open ? 'open drive' : 'run'}` : `${word} · ${sim.open ? 'your open drive' : "you're driving"}`
    big = live ? clock(eta(sim)) : clock(sim.plan.leave); ot = live ? 'ETA' : 'leave'
    foot = n ? `${n} of ${sim.seats} seats · ${sim.plan.riders.map(id => personName(id, name)).join(', ')}` : `No one yet · ${sim.seats} seats`
  }
  return (
    <motion.div ref={ref} data-runcard className="cd pad col on-a flare" onClick={e => open(e.currentTarget)} whileTap={{ scale: 0.98 }}
      style={{ gap: 2, cursor: 'pointer', borderRadius: 24, color: 'var(--on-a)' }}
      transition={spring.sheet} {...(live ? {} : { initial: arrive.initial, animate: arrive.animate })}>
      <div className="between">
        <span className="lbl" style={{ color: 'var(--on-a-2)' }}>{label}</span>
        {live && <span className="pill on-a" style={{ height: 26 }}><i className="dot" />Live</span>}
      </div>
      <span className="h2">{where(sim)}</span>
      <div className="between" style={{ marginTop: 12 }}>
        <div style={{ whiteSpace: 'nowrap' }}><span className="tnum" style={{ fontSize: 48, fontWeight: 600, letterSpacing: '-.04em', lineHeight: 1 }}><Roll text={big} /></span><span className="ot" style={{ fontSize: 19 }}>{ot}</span></div>
        <Ring size={64} stroke={7} value={n ? ridersIn(sim) / n : 0} color="#fff" track="rgba(255,255,255,.22)"><Icon n="car" /></Ring>
      </div>
      <span className="lbl" style={{ marginTop: 8, color: 'var(--on-a-2)' }}>{foot}</span>
      {sim.role === 'driver' && <Requests sim={sim} />}
      {sim.role === 'driver' && !live && <Press className="btn inv" style={{ marginTop: 16 }} onClick={e => { e.stopPropagation(); void startRun(); open(e.currentTarget) }}>Start the run</Press>}
    </motion.div>
  )
}

/** asks to join your drive, each answered here (D36) */
export function Requests({ sim, light }: { sim: Sim; light?: boolean }) {
  const { answer, name } = useApp()
  return (
    <AnimatePresence initial={false}>
      {sim.requests.map(id => (
        <motion.div key={id} className={'ask' + (light ? ' light' : '')} onClick={e => e.stopPropagation()}
          initial={{ opacity: 0, height: 0, marginTop: 0 }} animate={{ opacity: 1, height: 'auto', marginTop: 12 }} exit={{ opacity: 0, height: 0, marginTop: 0 }} transition={spring.sheet}>
          <Avatar initial={person(id).initial} />
          <div className="grow" style={{ minWidth: 0 }}>
            <b>{personName(id, name)}</b>
            <span>Asks to join · about +{addCost(sim, person(id).ll)} min</span>
          </div>
          <Press className="ask-no" onClick={() => answer(id, false)} aria-label={`Decline ${personName(id, name)}`}><Icon n="x" size={18} sw={2.2} /></Press>
          <Press className="ask-yes" onClick={() => answer(id, true)}>Add</Press>
        </motion.div>
      ))}
    </AnimatePresence>
  )
}

/** the other cars out in the group tonight (D37): where they are, seats left, and a way to ask */
function CarsOut() {
  const s = useApp()
  const cars = s.others.filter(o => o.status !== 'arrived')
  if (!cars.length) return null
  const mine = s.sim && s.sim.status !== 'arrived' && s.sim.group === s.group ? s.sim : undefined
  return (
    <motion.div className="col" style={{ gap: 12 }} {...arrive}>
      <div style={{ padding: '6px 4px 0' }}><span className="lbl">{activeCars(s).length} car{activeCars(s).length === 1 ? '' : 's'} out</span></div>
      <RunMap sim={mine} others={cars} height={168} />
      {cars.map(o => <CarRow key={o.id} o={o} inRun={!!s.sim && s.sim.status !== 'arrived'} />)}
    </motion.div>
  )
}

function CarRow({ o, inRun }: { o: Sim; inRun: boolean }) {
  const { name, askJoin } = useApp()
  const driver = personName(o.plan.driver, name)
  const closed = joinClosed(o)
  const seg = o.status === 'live' ? segments(o.plan)[o.seg] : null
  const now = !seg ? `leaves ${clock(o.plan.leave)}` : seg.i < o.plan.riders.length ? `live, ${seg.kind === 'stop' ? 'at' : 'to'} ${personName(o.plan.riders[seg.i], name)}'s` : 'live, last leg'
  return (
    <div className="cd pad row" style={{ gap: 14 }}>
      <span className="car-av">{driver[0]}</span>
      <div className="grow" style={{ minWidth: 0 }}>
        <b style={{ fontSize: 17 }}>{driver}'s car</b>
        <div className="lbl" style={{ fontWeight: 400 }}>{o.plan.destName} · {now}</div>
        <div className="seats" aria-label={`${seatsLeft(o)} of ${o.seats} seats left`}>
          {Array.from({ length: o.seats }, (_, i) => <i key={i} className={i < o.plan.riders.length ? 'f' : ''} />)}
          <span>{seatsLeft(o) > 0 ? `${seatsLeft(o)} left` : 'Full'}</span>
        </div>
      </div>
      {!inRun && (closed
        ? <span className="lbl" style={{ fontWeight: 500, textAlign: 'right' }}>{closed === 'full' ? 'Full' : 'Past the last stop'}</span>
        : o.asked
          ? <span className="row lbl" style={{ gap: 8 }}><Dots />Asked</span>
          : <Press className="join" onClick={() => void askJoin(o.id)}>Ask to join</Press>)}
    </div>
  )
}

// ---------------- Stats (D28) ----------------

type Board = 'drive' | 'late'
type Key = 'miles' | 'stops' | 'trips' | 'late' | 'lateMin'
const SORTS: Record<Board, [Key, string, string][]> = {
  drive: [['miles', 'Miles', 'mi'], ['stops', 'Stops', 'stops'], ['trips', 'Trips', 'trips']],
  late: [['late', 'Times late', 'times'], ['lateMin', 'Minutes late', 'min']],
}

function Stats() {
  const { stats, groups, group, name } = useApp()
  const [board, setBoard] = useState<Board>('drive')
  const [key, setKey] = useState<Key>('miles')
  const g = groups.find(x => x.id === group)
  const zero: Stat = { miles: 0, stops: 0, trips: 0, late: 0, lateMin: 0, rides: 0 }
  const people = [...(g?.members ?? []), 'me'].map(id => ({ id, name: id === 'me' ? name : person(id).name, initial: id === 'me' ? (name[0] ?? 'Y').toUpperCase() : person(id).initial, s: stats[id] ?? zero }))
  const sorted = [...people].sort((a, b) => b.s[key] - a.s[key])
  // before anyone has a number, you stand in the middle rather than wherever the member list put you
  const ranked = sorted.every(p => p.s[key] === 0) ? [...sorted.filter(p => p.id === 'me'), ...sorted.filter(p => p.id !== 'me')] : sorted
  const top = ranked[0]?.s[key] || 1
  const unit = SORTS[board].find(s => s[0] === key)![2]
  const podium = [1, 0, 2].map(i => ({ rank: i + 1, p: ranked[i] as typeof ranked[number] | undefined }))
  const me = stats.me ?? zero
  const rides = me.rides
  const pick = (b: Board) => { setBoard(b); setKey(SORTS[b][0][0]) }
  return (
    <>
      <div className="hero on-a" style={{ paddingBottom: 26 }}>
        <StatusBar onA />
        <div className="hero-in" style={{ gap: 14 }}>
          <div className="between"><h1 className="title" style={{ fontSize: 32 }}>Stats</h1><span className="lbl" style={{ color: 'var(--on-a-2)' }}>{g?.name ?? 'No group yet'}</span></div>
          <div className="seg-on-a">
            {(['drive', 'late'] as Board[]).map(b => (
              <Press key={b} className={board === b ? 'on' : ''} onClick={() => pick(b)}>
                {board === b && <motion.span layoutId="board-sel" className="sel" transition={spring.nav} />}
                <span style={{ position: 'relative' }}>{b === 'drive' ? 'Driving' : 'Late'}</span>
              </Press>
            ))}
          </div>
          <div className="row" style={{ gap: 8 }}>
            {SORTS[board].map(([k, l]) => (
              <Press key={k} className={'chip-on-a' + (key === k ? ' on' : '')} onClick={() => setKey(k)}>{l}</Press>
            ))}
          </div>
          <LayoutGroup>
            <div className="podium">
              {podium.map(({ rank, p }) => {
                const bar = <motion.span className="pbar" initial={false} animate={{ height: rank === 1 ? 64 : rank === 2 ? 44 : 30 }} transition={spring.nav} />
                // fewer than three people: the place is still there, just not taken yet
                if (!p) return <div key={'open' + rank} className={'pod open r' + rank} aria-label={`${ordinal(rank)} place is open`}><span className="pav"><i>{rank}</i></span>{bar}</div>
                return (
                  <motion.div key={p.id} layout transition={spring.nav} className={'pod r' + rank}>
                    <span className={'pav' + (p.id === 'me' ? ' me' : '')}>{p.initial}<i>{rank}</i></span>
                    <span className="pname">{p.id === 'me' ? 'You' : p.name}</span>
                    <span className="pnum tnum"><Roll text={String(p.s[key])} /></span>
                    <span className="punit">{unit}</span>
                    {bar}
                  </motion.div>
                )
              })}
            </div>
          </LayoutGroup>
        </div>
      </div>
      <div className="col" style={{ gap: 14, padding: '18px 20px 150px' }}>
        <div className="cd" style={{ padding: '6px 18px' }}>
          <LayoutGroup>
            {ranked.map((p, i) => (
              <motion.div key={p.id} layout transition={spring.nav} className="lb-row">
                <span className="tnum lb-rank">{i + 1}</span>
                <Avatar initial={p.initial} lg me={p.id === 'me'} />
                <div className="grow">
                  <div className="between"><b style={{ fontSize: 16 }}>{p.id === 'me' ? 'You' : p.name}</b><b className="tnum" style={{ fontSize: 16 }}>{p.s[key]} <span className="lbl" style={{ fontWeight: 400 }}>{unit}</span></b></div>
                  <div className="lb-track"><motion.i initial={false} animate={{ width: `${(p.s[key] / top) * 100}%` }} transition={spring.ring} className={board === 'late' ? 'late' : ''} /></div>
                </div>
              </motion.div>
            ))}
          </LayoutGroup>
        </div>
        <div className="between" style={{ padding: '8px 4px 0' }}><span className="lbl">You</span><span className="lbl" style={{ fontWeight: 400 }}>in this group</span></div>
        <div className="bento">
          <div className="cd pad"><span className="lbl">Driven</span><div className="bnum tnum">{me.miles}<span className="ot">mi</span></div><span className="lbl" style={{ fontWeight: 400 }}>{me.trips} trips · {me.stops} stops</span></div>
          <div className="cd pad between" style={{ alignItems: 'center' }}>
            <div><span className="lbl">On time</span><div className="bnum tnum">{rides - me.late}<span className="ot">/{rides}</span></div><span className="lbl" style={{ fontWeight: 400 }}>rides</span></div>
            <Ring size={56} stroke={6} value={rides ? (rides - me.late) / rides : 0}><Icon n="check" size={18} sw={2.4} /></Ring>
          </div>
          <div className="cd pad"><span className="lbl">Times late</span><div className="bnum tnum">{me.late}</div><span className="lbl" style={{ fontWeight: 400 }}>more than 5 min</span></div>
          <div className="cd pad"><span className="lbl">Minutes late</span><div className="bnum tnum">{me.lateMin}</div><span className="lbl" style={{ fontWeight: 400 }}>past the driver's wait</span></div>
        </div>
      </div>
    </>
  )
}

// ---------------- You ----------------

function You() {
  const { name, spotLabel, notifications, location, waitLimit, groups, group, push, saveProfile, setNotifications, setLocation, showToast } = useApp()
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(name)
  const g = groups.find(x => x.id === group)
  const Row = ({ k, v, on, flip }: { k: string; v?: string; on?: boolean; flip?: () => void }) => (
    <Press className="between set-row" style={{ width: '100%', padding: '14px 0', textAlign: 'left', gap: 14 }} onClick={flip}>
      <span style={{ fontSize: 16, fontWeight: 500, lineHeight: 1.3, minWidth: 0, flex: v !== undefined ? 'none' : 1 }}>{k}</span>
      {v !== undefined ? <span className="lbl" style={{ fontWeight: 400, textAlign: 'right', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{v}</span>
        : <span style={{ width: 50, height: 30, borderRadius: 99, background: on ? 'var(--a)' : '#E4E4E7', position: 'relative', transition: 'background .25s', flex: 'none' }}>
            <motion.i layout transition={spring.press} style={{ position: 'absolute', top: 3, left: on ? 23 : 3, width: 24, height: 24, borderRadius: 12, background: '#fff', boxShadow: '0 1px 3px rgba(0,0,0,.2)', display: 'block' }} />
          </span>}
    </Press>
  )
  const steps = [30, 60, 90, 120, 180, 300]
  const saveName = () => { setEditing(false); const t = draft.trim(); if (t && t !== name) void saveProfile({ name: t }) }
  const notif = async () => { const why = await setNotifications(!notifications); if (why) showToast(why) }
  return (
    <>
      <div className="between" style={{ padding: '0 4px', minHeight: 48 }}><h1 className="title" style={{ fontSize: 32 }}>You</h1></div>
      <div className="cd pad row">
        <Avatar initial={name.slice(0, 1).toUpperCase() || 'Y'} lg me />
        <div className="grow" style={{ minWidth: 0 }}>
          {editing
            ? <input value={draft} onChange={e => setDraft(e.target.value)} onBlur={saveName} onKeyDown={e => { if (e.key === 'Enter') saveName() }} autoFocus maxLength={20} aria-label="Your name" style={{ fontSize: 18, fontWeight: 600, width: '100%' }} />
            : <Press style={{ textAlign: 'left' }} onClick={() => { setDraft(name); setEditing(true) }} aria-label="Change your name"><b style={{ fontSize: 18 }}>{name}</b></Press>}
          <div className="lbl" style={{ fontWeight: 400 }}>{groups.length} group{groups.length === 1 ? '' : 's'} · tap your name to change it</div>
        </div>
      </div>
      <div className="cd" style={{ padding: '4px 20px' }}>
        <Row k="Pickup spot" v={spotLabel || 'Not set'} flip={() => push('spot')} />
        <Row k="Wait at a door when you drive" v={mmss(waitLimit)} flip={() => void saveProfile({ waitLimit: steps[(steps.indexOf(waitLimit) + 1) % steps.length] })} />
        <Row k="Notifications" on={notifications} flip={() => void notif()} />
        <Row k="Share the car's location while driving" on={location === 'driving'} flip={() => setLocation(location === 'driving' ? 'never' : 'driving')} />
      </div>
      {g && (
        <div className="cd pad col" style={{ gap: 4 }}>
          <span className="lbl">Invite to {g.name}</span>
          <div className="between" style={{ marginTop: 6 }}>
            <span className="tnum" style={{ fontSize: 26, fontWeight: 600, letterSpacing: '.08em' }}>{g.code}</span>
            <Press className="join" onClick={() => shareInvite(g)}>Share the link</Press>
          </div>
        </div>
      )}
      <p className="lbl" style={{ fontWeight: 400, lineHeight: 1.45, padding: '0 4px' }}>Your account lives on this phone. The car's location is shared only while you drive a run with Pick Up open, and riders never share theirs.</p>
    </>
  )
}
