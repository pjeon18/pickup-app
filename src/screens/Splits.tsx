import { AnimatePresence, motion } from 'framer-motion'
import { useApp, personName } from '../store'
import { spring } from '../lib/motion'
import { clock, mmss, off, signed, tone } from '../lib/format'
import { eta, liveDelta, segmentActuals } from '../lib/run'
import { Icon, Press, Ring, StatusBar } from '../ui'

export default function Splits() {
  const { sim, name, pop } = useApp()
  if (!sim) return null
  const d = liveDelta(sim)
  const done = sim.status === 'arrived'
  const total = sim.plan.arrive - sim.plan.leave
  const end = eta(sim)
  const spare = sim.plan.target - end
  const segs = segmentActuals(sim).map((s, k) => ({ ...s, k })).filter(s => s.done || s.live).reverse()
  const label = (s: typeof segs[number]) => s.kind === 'leg'
    ? `Drive to ${s.i < sim.plan.riders.length ? personName(sim.plan.riders[s.i], name) : sim.plan.destName}`
    : personName(sim.plan.riders[s.i], name) + (sim.plan.riders[s.i] === 'me' && sim.role === 'rider' ? ' (you)' : '')
  return (
    <div className="layer">
      <div className="scroll">
        <StatusBar />
        <div className="between" style={{ padding: '4px 20px 0' }}>
          <Press className="iconbtn" aria-label="Back" onClick={pop}><Icon n="back" size={20} /></Press>
          <span style={{ fontSize: 17, fontWeight: 600 }}>Splits</span>
          <span style={{ width: 44 }} />
        </div>
        <div className="col" style={{ gap: 14, padding: '16px 20px 60px' }}>
          <div className="cd pad">
            <span className="lbl">{sim.plan.destName}{sim.plan.mode === 'arrive' ? ` by ${clock(sim.plan.target)}` : ''} · vs plan</span>
            <div className="between" style={{ marginTop: 6 }}>
              <span className={'tnum ' + tone(d)} style={{ fontSize: signed(d).length > 6 ? 48 : 60, fontWeight: 600, letterSpacing: '-.045em', lineHeight: 1, whiteSpace: 'nowrap' }}>{signed(d)}</span>
              <Ring size={80} stroke={8} value={done ? 1 : Math.max(0, sim.t - sim.start) / total} color="var(--ink)"><Icon n={done ? 'flag' : 'car'} /></Ring>
            </div>
            <p style={{ fontSize: 16, fontWeight: 500, marginTop: 10 }}>
              {done ? 'Arrived' : 'ETA'} {clock(end)}{sim.plan.mode !== 'arrive' ? '' : ' · '}{sim.plan.mode !== 'arrive' ? '' : spare >= 0 ? `${off(spare)} to spare` : `${off(spare)} past ${clock(sim.plan.target)}`}
            </p>
          </div>
          <div className="cd" style={{ padding: '4px 20px' }}>
            {done
              ? <p className="lbl" style={{ fontWeight: 400, padding: '16px 0' }}>Per-stop splits close when the run ends. The feed keeps the arrival time and the margin.</p>
              : (
                <AnimatePresence initial={false}>
                  {segs.map(s => {
                    const live = !s.done
                    const delta = s.done ? s.delta : s.delta
                    const sub = s.kind === 'stop' ? (s.done ? (s.act <= 0 ? 'Out before the car arrived' : `Waited ${mmss(s.act)}`) : `Waiting ${mmss(s.act)}`) : null
                    return (
                      <motion.div key={`${s.k}-${s.done ? 'd' : 'l'}`} layout className={'sp' + (s.kind === 'leg' ? ' leg' : '') + (live ? ' now' : '')}
                        initial={{ opacity: 0, y: -10, backgroundColor: s.done ? (delta > 0 ? '#FDE7E5' : delta < 0 ? '#E3F5EA' : '#fff') : '#fff' }}
                        animate={{ opacity: 1, y: 0, backgroundColor: 'rgba(255,255,255,0)' }}
                        transition={{ ...spring.sheet, backgroundColor: { duration: 1.8, ease: [0.22, 1, 0.36, 1] } }}
                        style={{ margin: '0 -12px', padding: s.kind === 'leg' ? '8px 12px' : '12px', borderRadius: 12 }}>
                        <span className="nm">{label(s)}{sub && <small>{sub}</small>}</span>
                        <span className={'d ' + (s.done ? tone(delta) : '')}>{s.done ? signed(delta) : delta > 0 ? signed(delta) : 'now'}</span>
                      </motion.div>
                    )
                  })}
                </AnimatePresence>
              )}
            {!done && Math.abs(sim.start) >= 30 && <div className="sp leg" style={{ margin: '0 -12px', padding: '8px 12px' }}><span className="nm">Left {sim.start > 0 ? 'late' : 'early'}</span><span className={'d ' + tone(sim.start)}>{signed(sim.start)}</span></div>}
          </div>
          <p className="lbl" style={{ fontWeight: 400, padding: '0 4px' }}>Each stop is planned at {mmss(sim.plan.stopT)}. Green is time gained, red is time lost.</p>
        </div>
      </div>
    </div>
  )
}
