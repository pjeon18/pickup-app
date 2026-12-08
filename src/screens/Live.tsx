import { motion } from 'framer-motion'
import { useLayoutEffect, useRef, type ReactNode } from 'react'
import { useApp, myStop, personName } from '../store'
import { clock, mins, mmss, ordinal, signed } from '../lib/format'
import { eta, etaToStop, legLeft, stopTime, liveDelta, readyAt, ridersIn, segments, stopsBefore, type Sim } from '../lib/run'
import { whenWord } from '../lib/time'
import { Icon, Press, Ring, Roll, StatusBar, Timeline, type TlRow } from '../ui'
import { RunMap } from '../RunMap'
import { Requests } from './Tabs'

function Hero({ top, live, when = 'Tonight', k, big, ot, ring, msg, over, cta, ticking }: {
  top: string; live: boolean; when?: string; k: string; big: string; ot?: string; ring: ReactNode; msg: string; over?: string; cta: ReactNode; ticking?: boolean
}) {
  const pop = useApp(s => s.pop)
  // shrink the number until it clears the ring, whatever the value
  const fit = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const el = fit.current
    if (!el) return
    let size = 76
    el.style.setProperty('--big', `${size}px`)
    while (el.scrollWidth > el.clientWidth + 1 && size > 40) { size -= 4; el.style.setProperty('--big', `${size}px`) }
  }, [big, ot])
  return (
    <div className="hero on-a">
      <StatusBar onA />
      <div className="hero-in">
        <div className="toprow">
          <Press className="iconbtn on-a" style={{ width: 40, height: 40 }} aria-label="Close" onClick={pop}><Icon n="down" size={20} /></Press>
          <span>{top}</span>
          <span className="pill on-a" style={{ opacity: live ? 1 : 0.6 }}>{live && <i className="dot" />}{live ? 'Live' : when}</span>
        </div>
        <span className="k">{k}</span>
        {/* the ring centers on the big number, not on the label above it */}
        <div className="between">
          <div ref={fit} style={{ whiteSpace: 'nowrap', minWidth: 0, flex: 1, overflow: 'hidden' }}><span className="big tnum" style={{ fontSize: 'var(--big, 76px)' }}>{ticking ? big : <Roll text={big} />}</span>{ot && <span className="ot">{ot}</span>}</div>
          {ring}
        </div>
        <span className="msg">{msg}</span>
        {over && <motion.span className="over mono" initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}>{over}</motion.span>}
        <div style={{ marginTop: 14 }}>{cta}</div>
      </div>
    </div>
  )
}

const onRing = { color: '#fff', track: 'rgba(255,255,255,.22)' }

function rows(sim: Sim, me: string): TlRow[] {
  const driver = personName(sim.plan.driver, me)
  const out: TlRow[] = sim.plan.riders.map((id, i) => {
    const l = sim.log[i]
    const mine = id === 'me'
    const atDoor = l.arrived !== undefined && l.inAt === undefined
    const r = readyAt(sim, i)
    const outside = r !== undefined && sim.t >= r
    return {
      key: id,
      name: mine && sim.role === 'rider' ? 'You' : personName(id, me),
      detail: l.inAt !== undefined ? 'In the car' : atDoor ? (outside ? 'Outside' : sim.role === 'driver' ? 'Not out yet' : `${driver} is outside`) : mine ? 'Your stop' : 'Be outside',
      value: l.inAt !== undefined ? 'In' : atDoor ? 'At the door' : clock(stopTime(sim, i)),
      state: l.inAt !== undefined ? 'done' : (mine && sim.role === 'rider') || (sim.role === 'driver' && sim.status === 'live' && segments(sim.plan)[sim.seg].i === i) ? 'me' : 'up',
    }
  })
  out.push({
    key: 'dest', name: sim.plan.destName,
    detail: sim.status === 'arrived' ? 'Arrived' : sim.plan.mode === 'arrive' ? `Arrive by ${clock(sim.plan.target)}` : 'ETA',
    value: clock(eta(sim)),
    state: sim.status === 'arrived' ? 'end-done' : 'end',
  })
  return out
}

function SplitsLink({ sim }: { sim: Sim }) {
  const push = useApp(s => s.push)
  if (sim.status !== 'live') return null
  const d = liveDelta(sim)
  return (
    <Press className="cd between" style={{ padding: '16px 20px', width: '100%' }} onClick={() => push('splits')}>
      <span style={{ fontSize: 16, fontWeight: 600 }}>Splits</span>
      <span className="row" style={{ gap: 8 }}><span className={'mono ' + (Math.round(d) > 0 ? 'lose' : Math.round(d) < 0 ? 'gain' : '')} style={{ fontSize: 16, fontWeight: 600 }}>{signed(d)}</span><span style={{ color: 'var(--ink-3)', transform: 'rotate(180deg)', display: 'grid' }}><Icon n="back" size={18} /></span></span>
    </Press>
  )
}

function Shell({ hero, sim }: { hero: ReactNode; sim: Sim }) {
  const name = useApp(s => s.name)
  const others = useApp(s => s.others).filter(o => o.status !== 'arrived')
  return (
    <div className="layer">
      <motion.div className="scroll" initial={{ opacity: 0.6, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}>
        {hero}
        <div className="col" style={{ gap: 18, padding: '22px 20px 60px' }}>
          {sim.role === 'driver' && sim.requests.length > 0 && <div className="cd pad" style={{ paddingTop: 6 }}><Requests sim={sim} light /></div>}
          <RunMap sim={sim} others={others} height={210} focus={sim.role === 'driver' && sim.status === 'live' ? segments(sim.plan)[sim.seg].i : undefined} />
          <SplitsLink sim={sim} />
          <Timeline rows={rows(sim, name)} />
        </div>
      </motion.div>
    </div>
  )
}

export function RiderLive() {
  const { sim, name, imOutside, push, leaveRun } = useApp()
  if (!sim) return null
  const k = myStop(sim), log = sim.log[k]
  if (!log) return null
  const when = whenWord(sim.plan.leave)
  const two = (main: ReactNode) => <div className="col" style={{ gap: 8 }}>{main}{sim.status === 'scheduled' && <Press className="btn quiet on-a" style={{ color: 'var(--on-a-2)', height: 40 }} onClick={() => void leaveRun()}>I can't make it</Press>}</div>
  const driver = personName(sim.plan.driver, name)
  const n = sim.plan.riders.length
  const live = sim.status === 'live'
  const top = `${driver}'s run`
  const ring = (v: number, over = 0, icon = 'car') => <Ring size={92} stroke={8} value={v} over={over} {...onRing}><Icon n={icon} size={26} /></Ring>
  let hero: ReactNode
  if (log.inAt !== undefined || sim.status === 'arrived') {
    hero = <Hero top={top} live={live} k={sim.status === 'arrived' ? `Arrived at ${sim.plan.destName}` : `${sim.plan.destName} ETA`}
      big={clock(eta(sim))} ring={ring(ridersIn(sim) / n)}
      msg={`${signed(liveDelta(sim))} vs plan`} cta={<Press className="btn inv" onClick={() => push('splits')}>See splits</Press>} />
  } else if (log.arrived !== undefined && log.outside === undefined) {
    const w = sim.t - log.arrived
    hero = <Hero top={top} live ticking k={`${driver}'s outside`} big={mmss(w)} ot={`/${mmss(sim.plan.stopT)}`}
      ring={ring(Math.min(w, sim.plan.stopT) / (sim.plan.stopT * 4), Math.max(0, w - sim.plan.stopT) / (sim.plan.stopT * 4), 'clock')}
      msg={`At your stop since ${clock(sim.plan.leave + log.arrived)}`} over={w > sim.plan.stopT ? `${signed(w - sim.plan.stopT)} over plan` : undefined}
      cta={<Press className="btn inv" onClick={() => void imOutside()}>I'm coming</Press>} />
  } else if (log.outside !== undefined) {
    hero = <Hero top={top} live={live} when={when} k={log.arrived !== undefined ? `${driver} is here` : live ? `${driver} arrives in` : 'Be outside at'}
      big={log.arrived !== undefined ? 'Now' : live ? `${mins(etaToStop(sim, k))}` : clock(stopTime(sim, k))} ot={log.arrived !== undefined || !live ? undefined : 'min'}
      ring={ring(ridersIn(sim) / n)} msg={`Outside since ${clock(sim.plan.leave + log.outside)}`}
      cta={two(<Press className="btn inv" disabled>Outside</Press>)} />
  } else {
    const b = stopsBefore(sim, k)
    hero = <Hero top={top} live={live} when={when} k="Be outside at" big={clock(stopTime(sim, k))} ring={ring(ridersIn(sim) / n)}
      msg={live ? (b === 0 ? `You're next · ${mins(etaToStop(sim, k))} min` : `${b} stop${b > 1 ? 's' : ''} before you · ${mins(etaToStop(sim, k))} min`) : `${driver} leaves at ${clock(sim.plan.leave)} · you're ${ordinal(k + 1)}`}
      cta={two(<Press className="btn inv" onClick={() => void imOutside()}>I'm outside</Press>)} />
  }
  return <Shell hero={hero} sim={sim} />
}

export function DriverLive() {
  const { sim, name, startRun, pickUp, here, nudge, cancelRun } = useApp()
  if (!sim) return null
  const ring = (v: number, over = 0, icon = 'car') => <Ring size={92} stroke={8} value={v} over={over} {...onRing}><Icon n={icon} size={26} /></Ring>
  let hero: ReactNode
  if (sim.status === 'scheduled') {
    hero = <Hero top={sim.open ? 'Your open drive' : 'Your run'} live={false} when={whenWord(sim.plan.leave)} k="Leave at" big={clock(sim.plan.leave)} ring={ring(0)}
      msg={sim.plan.riders.length ? `${sim.plan.riders.length} of ${sim.seats} seats · ${personName(sim.plan.riders[0], name)} first at ${clock(sim.plan.stops[0].arrive)}` : `No one yet · ${sim.seats} seats open`}
      cta={<div className="col" style={{ gap: 8 }}><Press className="btn inv" onClick={() => void startRun()}>Start the run</Press><Press className="btn quiet on-a" style={{ color: 'var(--on-a-2)', height: 40 }} onClick={() => { if (confirm('Cancel this drive? Everyone in it is told.')) void cancelRun() }}>Cancel the drive</Press></div>} />
  } else if (sim.status === 'arrived') {
    hero = <Hero top="Your run" live={false} k={`Arrived at ${sim.plan.destName}`} big={clock(eta(sim))} ring={ring(1, 0, 'flag')}
      msg={`${signed(liveDelta(sim))} vs plan`} cta={null} />
  } else {
    const seg = segments(sim.plan)[sim.seg]
    const last = seg.i >= sim.plan.riders.length
    const who = last ? sim.plan.destName : personName(sim.plan.riders[seg.i], name)
    if (seg.kind === 'leg') {
      const left = legLeft(sim), el = Math.max(0, sim.t - sim.segStart)
      const to = last ? sim.plan.destLL : sim.plan.stops[seg.i].ll
      const maps = `https://maps.apple.com/?daddr=${to[1]},${to[0]}&dirflg=d`
      hero = <Hero top={`Driving to ${who}`} live k={last ? `Last stop · ${who}` : `Next stop · ${who}`} big={`${mins(left)}`} ot="min"
        ring={ring(sim.frac ?? el / (el + left || 1))}
        msg={last ? `ETA ${clock(eta(sim))} · ${signed(liveDelta(sim))} vs plan` : `${who}'s time is ${clock(sim.plan.stops[seg.i].arrive)}`}
        cta={<div className="row" style={{ gap: 10 }}><a className="btn soft" style={{ flex: 1, display: 'grid', placeItems: 'center', textDecoration: 'none' }} href={maps} target="_blank" rel="noreferrer">Navigate</a><Press className="btn inv" style={{ flex: 1.3 }} onClick={() => void here()}>{last ? "We've arrived" : "I'm here"}</Press></div>} />
    } else {
      const w = sim.t - sim.log[seg.i].arrived!
      const r = readyAt(sim, seg.i)
      const ready = r !== undefined && sim.t >= r
      hero = <Hero top={`At ${who}'s`} live ticking k={ready ? `${who} is outside` : `Waiting for ${who}`} big={mmss(w)} ot={`/${mmss(sim.plan.stopT)}`}
        ring={ring(Math.min(w, sim.plan.stopT) / (sim.plan.stopT * 4), Math.max(0, w - sim.plan.stopT) / (sim.plan.stopT * 4), 'clock')}
        msg={`${who}'s time was ${clock(sim.plan.stops[seg.i].arrive)}`} over={w > sim.plan.stopT ? `${signed(w - sim.plan.stopT)} over plan` : undefined}
        cta={<div className="row" style={{ gap: 10 }}>{!ready && <Press className="btn soft" style={{ flex: 1 }} onClick={nudge}>Nudge</Press>}<Press className="btn inv" style={{ flex: 1.6 }} onClick={() => void pickUp()}>{who}'s in</Press></div>} />
    }
  }
  return <Shell hero={hero} sim={sim} />
}

