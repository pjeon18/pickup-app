import { Reorder } from 'framer-motion'
import { useMemo, useRef, useState } from 'react'
import { useApp, person, personName } from '../store'
import { spring } from '../lib/motion'
import { clock } from '../lib/format'
import { timesFor } from '../lib/run'
import { PlanMap } from '../RunMap'
import { mmss } from '../lib/format'
import { Icon, Press, Roll, StatusBar } from '../ui'


export default function Plan() {
  const { setup, order, reorder, sendPlan, popTo, pop, name, waitLimit, planned, planning } = useApp()
  const first = useRef<string | null>(null)
  if (planned && first.current === null) first.current = planned.order.join()
  const [sending, setSending] = useState(false)
  const plan = useMemo(() => planned ? timesFor(planned.legs, setup.mode === 'arrive' ? 'arrive' : 'leave', setup.time, waitLimit) : null, [planned, setup, waitLimit])
  const stale = !planned || planned.order.join() !== order.join()   // a dragged order is being re-routed
  const suggested = first.current === order.join()
  const send = async () => { setSending(true); await sendPlan(); setSending(false); popTo('tabs') }
  const dest = setup.dest
  if (!dest) return null
  const t = (v: number | undefined) => v === undefined || stale ? '…' : clock(v)
  return (
    <div className="layer">
      <div className="scroll">
        <StatusBar />
        <div className="between" style={{ padding: '4px 20px 0' }}>
          <Press className="iconbtn" aria-label="Back" onClick={pop}><Icon n="back" size={20} /></Press>
          <span style={{ fontSize: 17, fontWeight: 600 }}>Plan</span>
          <span style={{ width: 44 }} />
        </div>
        <div className="col" style={{ gap: 14, padding: '16px 20px 140px' }}>
          {planned ? <PlanMap from={planned.from} stops={order.map(id => ({ id, ll: person(id).ll! }))} dest={dest.ll} geom={stale ? [] : planned.geom} /> : <div className="map cd" style={{ height: 200, display: 'grid', placeItems: 'center' }}><span className="lbl">{planning ? 'Working out the route' : 'No route yet'}</span></div>}
          <div className="cd pad">
            <span className="lbl">{dest.name} · {setup.mode === 'arrive' ? `arrive by ${clock(setup.time)}` : `leave at ${clock(setup.time)}`}</span>
            <div className="between" style={{ marginTop: 6 }}>
              <div><span className="tnum" style={{ fontSize: 52, fontWeight: 600, letterSpacing: '-.04em', lineHeight: 1 }}><Roll text={t(plan?.leave)} /></span><span className="ot">leave</span></div>
              <div style={{ textAlign: 'right' }}><div className="lbl">Arrive</div><b className="tnum" style={{ fontSize: 22 }}><Roll text={t(plan?.arrive)} /></b></div>
            </div>
          </div>
          <div className="between" style={{ padding: '6px 4px 0' }}>
            <span className="lbl">{!planned ? 'Finding the shortest order' : suggested ? 'Suggested order: shortest drive' : 'Your order'}</span>
            <span className="lbl" style={{ fontWeight: 400 }}>Drag to change</span>
          </div>
          <Reorder.Group axis="y" values={order} onReorder={reorder} className="col" style={{ gap: 10, listStyle: 'none' }}>
            {order.map((id, i) => (
              <Reorder.Item key={id} value={id} className="cd" style={{ borderRadius: 20, padding: '14px 16px', display: 'flex', alignItems: 'center', gap: 14, cursor: 'grab', position: 'relative' }}
                whileDrag={{ scale: 1.03, boxShadow: '0 24px 40px -18px rgba(17,17,18,.35)' }} transition={spring.nav}>
                <span style={{ width: 28, height: 28, borderRadius: 14, background: 'var(--a)', color: '#fff', display: 'grid', placeItems: 'center', fontSize: 14, fontWeight: 700, flex: 'none' }}>{i + 1}</span>
                <div className="grow"><b style={{ fontSize: 17 }}>{personName(id, name)}</b><div className="lbl" style={{ fontWeight: 400 }}>{person(id).spot}</div></div>
                <div style={{ textAlign: 'right' }}><div className="lbl" style={{ fontSize: 12 }}>Be outside</div><b className="tnum" style={{ fontSize: 18 }}><Roll text={t(plan?.stops[i])} /></b></div>
                <span style={{ color: '#B4B4BC', marginLeft: 2 }}><Icon n="grip" size={20} /></span>
              </Reorder.Item>
            ))}
          </Reorder.Group>
          <div className="row" style={{ padding: '4px 16px', gap: 14 }}>
            <span style={{ width: 28, height: 28, borderRadius: 8, background: '#111112', flex: 'none' }} />
            <div className="grow"><b style={{ fontSize: 17 }}>{dest.name}</b><div className="lbl" style={{ fontWeight: 400 }}>Each stop gets {mmss(waitLimit)}, your wait time</div></div>
            <b className="tnum" style={{ fontSize: 18 }}>{t(plan?.arrive)}</b>
          </div>
        </div>
      </div>
      <div className="fade-bottom" />
      <div style={{ position: 'absolute', left: 20, right: 20, bottom: 'calc(24px + env(safe-area-inset-bottom))', zIndex: 30 }}>
        <Press className="btn" disabled={stale || sending} onClick={() => void send()}>{sending ? 'Sending' : stale ? 'Working out the route' : 'Send everyone their time'}</Press>
      </div>
    </div>
  )
}
