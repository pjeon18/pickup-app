import { animate, motion, useMotionValue, useMotionValueEvent } from 'framer-motion'
import { useEffect, useState } from 'react'
import { useApp, person, personName } from '../store'
import { arrive, spring } from '../lib/motion'
import { clockSec, mmss, off, signed } from '../lib/format'
import { Icon, Press, Ring, StatusBar } from '../ui'

/** a number that counts up to its value: rises fast, then eases into place (D39) */
function useCountUp(to: number, delay: number) {
  const v = useMotionValue(0)
  const [now, setNow] = useState(0)
  useMotionValueEvent(v, 'change', x => setNow(x))
  useEffect(() => {
    const c = animate(v, to, { duration: 1.1, delay, ease: [0.16, 1, 0.3, 1] })
    return () => c.stop()
  }, [to, delay, v])
  return now
}

export default function Arrived() {
  const { sim, name, popTo, setTab, showToast } = useApp()
  const share = async () => {
    if (!sim) return
    const text = `${sim.plan.destName} at ${clockSec(Math.round(sim.plan.leave + (sim.arrivedAt ?? 0))).slice(0, -3)} with Pick Up`
    try { if (navigator.share) await navigator.share({ text }); else { await navigator.clipboard.writeText(text); showToast('Copied') } } catch { /* closed the share sheet */ }
  }
  const [fill, setFill] = useState(0)
  useEffect(() => { const t = setTimeout(() => setFill(1), 250); return () => clearTimeout(t) }, [])
  const abs = sim ? Math.round(sim.plan.leave + (sim.arrivedAt ?? 0)) : 0   // whole seconds, so every number on the screen agrees
  const spare = sim ? sim.plan.target - abs : 0
  const byTime = sim?.plan.mode === 'arrive'   // a leave-at or open drive has no time to beat
  const n = sim?.plan.riders.length ?? 0
  const counted = useCountUp(byTime ? Math.abs(spare) : n, 0.3)
  if (!sim) return null
  const ids = [sim.plan.driver, ...sim.plan.riders]
  const people = ids.map(id => id === 'me' ? 'you' : personName(id, name))
  const list = people.join(', ').replace(/, ([^,]*)$/, ' and $1')
  const seq = (i: number) => ({ ...arrive, transition: { ...arrive.transition, delay: 0.35 + i * 0.08 } })
  const face = (id: string) => id === 'me' ? (name[0] ?? 'Y').toUpperCase() : person(id).initial
  return (
    <div className="layer blue on-a" style={{ display: 'flex', flexDirection: 'column', color: 'var(--on-a)' }}>
      <StatusBar onA />
      <div className="col" style={{ flex: 1, alignItems: 'center', justifyContent: 'center', textAlign: 'center', padding: '0 28px', gap: 14, position: 'relative' }}>
        {/* soft light rises behind the ring, then settles (feathered, ~0.5 s up, ~2 s down) */}
        <motion.div className="arrive-glow" initial={{ opacity: 0, scale: 0.7 }}
          animate={{ opacity: [0, 0.9, 0.45], scale: [0.7, 1.08, 1] }} transition={{ duration: 2.5, times: [0, 0.2, 1], ease: 'easeOut', delay: 0.15 }} />
        <motion.span className="k" style={{ fontSize: 16, color: 'var(--on-a-2)', position: 'relative' }} {...seq(0)}>Arrived at {sim.plan.destName}</motion.span>
        <motion.div style={{ position: 'relative' }} initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 220, damping: 22 }}>
          <Ring size={208} stroke={11} value={fill} color="#fff" track="rgba(255,255,255,.22)">
            <div className="col" style={{ alignItems: 'center' }}>
              <span className="tnum" style={{ fontSize: 58, fontWeight: 600, letterSpacing: '-.045em', lineHeight: 1 }}>{!byTime ? Math.round(counted) : mmss(counted)}</span>
              <span style={{ fontSize: 15, color: 'var(--on-a-2)', marginTop: 6 }}>{!byTime ? 'picked up' : spare >= 0 ? 'to spare' : 'late'}</span>
            </div>
          </Ring>
        </motion.div>
        {/* everyone in the car drops into a row, one by one (overshoot on arrival, D21) */}
        <div className="arrive-faces" aria-label={list}>
          {ids.map((id, k) => (
            <motion.span key={id} className={'av lg' + (id === 'me' ? ' me' : '')} initial={{ y: -28, opacity: 0, scale: 0.6 }} animate={{ y: 0, opacity: 1, scale: 1 }}
              transition={{ ...spring.press, delay: 0.7 + k * 0.09 }}>{face(id)}</motion.span>
          ))}
        </div>
        <motion.h1 style={{ fontSize: 30, fontWeight: 600, letterSpacing: '-.025em', position: 'relative' }} {...seq(4)}>{sim.plan.destName} at {clockSec(abs)}</motion.h1>
        <motion.p style={{ fontSize: 16, color: 'var(--on-a-2)', lineHeight: 1.45, position: 'relative' }} {...seq(5)}>
          {!byTime ? `Left at ${clockSec(sim.plan.leave).slice(0, -3)}` : spare >= 0 ? `${off(spare)} before ${clockSec(sim.plan.target).slice(0, -3)}` : `${off(spare)} late`} · {signed(abs - sim.plan.arrive)} vs plan<br />{list[0].toUpperCase() + list.slice(1)}
        </motion.p>
      </div>
      <motion.div className="col" style={{ gap: 10, padding: '0 24px calc(32px + env(safe-area-inset-bottom))' }} {...seq(6)}>
        <Press className="btn inv" onClick={() => void share()}><span className="row" style={{ gap: 8 }}><Icon n="share" size={20} />Share the run</span></Press>
        <Press className="btn soft" onClick={() => { setTab('group'); popTo('tabs') }}>Done</Press>
      </motion.div>
    </div>
  )
}
