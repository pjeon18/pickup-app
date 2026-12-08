import { AnimatePresence, motion } from 'framer-motion'
import { useState } from 'react'
import { useApp, person, type Setup } from '../store'
import { spring } from '../lib/motion'
import { clock } from '../lib/format'
import type { NodeId } from '../lib/run'
import { isPM, nowSod, whenWord } from '../lib/time'
import { PlaceSearch } from './Spot'
import { Avatar, Icon, Press, Roll } from '../ui'

const slide = {
  enter: (d: number) => ({ x: d > 0 ? 44 : -44, opacity: 0 }),
  center: { x: 0, opacity: 1 },
  exit: (d: number) => ({ x: d > 0 ? -44 : 44, opacity: 0 }),
}

export default function Setup() {
  const { setup, setSetup, pop, planRun, postOpen, planning, places, spotLL } = useApp()
  const open = setup.mode === 'open'
  const [step, setStep] = useState(0)
  const [dir, setDir] = useState(1)
  const go = (n: number) => { setDir(n > step ? 1 : -1); setStep(n) }
  const titles = [open ? 'When are you leaving?' : 'When do you need to be there?', 'Where to?', open ? 'How many seats?' : "Who's in?"]
  const subs = [
    open ? 'Friends ask to join. Each one you add is picked up at the end, until the car is full or you leave the last stop.' : 'The app works back from this to set each pickup time.',
    'Everyone sees it on their pickup.',
    open ? 'Asking closes when they fill up.' : "They'll each get their own time to be outside."]
  return (
    <div className="col" style={{ height: '100%', background: '#fff' }}>
      <div style={{ width: 40, height: 5, borderRadius: 3, background: '#D4D4D8', margin: '8px auto 0' }} />
      <div className="row" style={{ padding: '14px 24px 0', gap: 16 }}>
        <Press className="iconbtn" aria-label={step ? 'Back' : 'Close'} onClick={() => step ? go(step - 1) : pop()}><Icon n={step ? 'back' : 'x'} size={20} /></Press>
        <div className="prog"><motion.div initial={false} animate={{ width: `${((step + 1) / 3) * 100}%` }} transition={spring.nav} /></div>
      </div>
      <div style={{ position: 'relative', flex: 1 }}>
        <AnimatePresence initial={false} custom={dir} mode="popLayout">
          <motion.div key={step} custom={dir} variants={slide} initial="enter" animate="center" exit="exit"
            transition={{ x: spring.nav, opacity: { duration: 0.22 } }}
            style={{ position: 'absolute', inset: 0, padding: '24px 24px 24px', display: 'flex', flexDirection: 'column', overflowY: 'auto' }}>
            <h1 className="title">{titles[step]}</h1>
            <p className="sub" style={{ marginTop: 10 }}>{subs[step]}</p>
            <div className="col" style={{ gap: 12, marginTop: 24 }}>
              {step === 0 && <When />}
              {step === 1 && (
                <>
                  <PlaceSearch value={setup.dest?.name ?? ''} placeholder="Search a place or an address" near={spotLL} extra={places} onPick={p => setSetup({ dest: p })} />
                  {setup.dest && (
                    <div className="opt sel">
                      <span className="radio"><motion.i initial={{ scale: 0 }} animate={{ scale: 1 }} transition={spring.press} /></span>
                      <div className="grow"><b>{setup.dest.name}</b><small>{setup.dest.sub}</small></div>
                    </div>
                  )}
                </>
              )}
              {step === 2 && (open ? <Seats /> : <Who />)}
            </div>
          </motion.div>
        </AnimatePresence>
      </div>
      <div style={{ padding: '12px 24px calc(28px + env(safe-area-inset-bottom))' }}>
        <Press className="btn" disabled={planning || (step === 1 && !setup.dest) || (step === 2 && !open && setup.riders.length === 0)} onClick={() => step < 2 ? go(step + 1) : open ? void postOpen() : void planRun()}>
          {planning ? 'Working out the route' : step < 2 ? 'Continue' : open ? 'Post the drive' : `Plan ${setup.riders.length} pickup${setup.riders.length === 1 ? '' : 's'}`}
        </Press>
      </div>
    </div>
  )
}

function When() {
  const { setup, setSetup } = useApp()
  const opts: [Setup['mode'], string, string][] = [['arrive', 'Arrive by', 'Get there at a set time'], ['leave', 'Leave at', 'Start the run at a set time'], ['open', 'Open drive', 'Leave at a set time. Friends ask to join']]
  const t = clock(setup.time)
  return (
    <>
      {opts.map(([id, title, sub]) => (
        <Press key={id} className={'opt' + (setup.mode === id ? ' sel' : '')} onClick={() => setSetup({ mode: id, time: Math.ceil((nowSod() + (id === 'arrive' ? 3600 : 1200)) / 300) * 300 })} aria-pressed={setup.mode === id}>
          <span className="radio">{setup.mode === id && <motion.i initial={{ scale: 0 }} animate={{ scale: 1 }} transition={spring.press} />}</span>
          <div className="grow"><b>{title}</b><small>{sub}</small></div>
        </Press>
      ))}
      <div className="cd between" style={{ padding: '14px 14px 14px 20px', marginTop: 4 }}>
        <Press className="iconbtn" style={{ boxShadow: 'none', background: 'var(--canvas)' }} aria-label="5 minutes earlier" disabled={setup.time - 300 < nowSod()} onClick={() => setSetup({ time: setup.time - 300 })}><span style={{ fontSize: 24, lineHeight: 1 }}>−</span></Press>
        <div style={{ textAlign: 'center' }}>
          <span className="tnum" style={{ fontSize: 44, fontWeight: 600, letterSpacing: '-.04em' }}><Roll text={t} /></span><span className="ot">{isPM(setup.time) ? 'PM' : 'AM'}</span>
          <div className="lbl">{whenWord(setup.time)}</div>
        </div>
        <Press className="iconbtn" style={{ boxShadow: 'none', background: 'var(--canvas)' }} aria-label="5 minutes later" onClick={() => setSetup({ time: setup.time + 300 })}><Icon n="plus" size={20} /></Press>
      </div>
    </>
  )
}

function Seats() {
  const { setup, setSetup } = useApp()
  return (
    <div className="cd between" style={{ padding: '14px 14px 14px 20px' }}>
      <Press className="iconbtn" style={{ boxShadow: 'none', background: 'var(--canvas)' }} aria-label="One fewer seat" disabled={setup.seats <= 1} onClick={() => setSetup({ seats: setup.seats - 1 })}><span style={{ fontSize: 24, lineHeight: 1 }}>−</span></Press>
      <div style={{ textAlign: 'center' }}>
        <span className="tnum" style={{ fontSize: 44, fontWeight: 600, letterSpacing: '-.04em' }}><Roll text={String(setup.seats)} /></span><span className="ot">seats</span>
        <div className="seats" style={{ justifyContent: 'center', marginTop: 6 }}>{Array.from({ length: setup.seats }, (_, i) => <i key={i} />)}</div>
      </div>
      <Press className="iconbtn" style={{ boxShadow: 'none', background: 'var(--canvas)' }} aria-label="One more seat" disabled={setup.seats >= 6} onClick={() => setSetup({ seats: setup.seats + 1 })}><Icon n="plus" size={20} /></Press>
    </div>
  )
}

function Who() {
  const { setup, setSetup, groups, group, others, asks } = useApp()
  // anyone already in another car isn't offered; friends who asked for a ride come first
  const taken = others.filter(o => o.status !== 'arrived').flatMap(o => [o.plan.driver, ...o.plan.riders])
  const ids: NodeId[] = (groups.find(g => g.id === group)?.members ?? []).filter(m => !taken.includes(m)).sort((a, b) => +asks.includes(b) - +asks.includes(a))
  if (!ids.length) return <p className="note">No one else is free in this group right now. Invite friends from the Group tab, or post an open drive.</p>
  const toggle = (id: NodeId) => setSetup({ riders: setup.riders.includes(id) ? setup.riders.filter(r => r !== id) : [...setup.riders, id] })
  return (
    <div className="cd" style={{ padding: '4px 18px' }}>
      {ids.map((id, i) => {
        const on = setup.riders.includes(id), p = person(id)
        return (
          <Press key={id} className="row" disabled={!p.ll} style={{ width: '100%', padding: '14px 0', borderBottom: i < ids.length - 1 ? '1px solid var(--line)' : 0, textAlign: 'left', opacity: p.ll ? 1 : 0.5 }} onClick={() => toggle(id)} aria-pressed={on}>
            <Avatar initial={p.initial} lg />
            <div className="grow"><b style={{ fontSize: 17 }}>{p.name}</b><div className="lbl" style={{ fontWeight: 400 }}>{!p.ll ? 'No pickup spot set yet' : asks.includes(id) ? `Asked for a ride · ${p.spot}` : p.spot}</div></div>
            <span className={'check' + (on ? ' on' : '')}>{on && <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} transition={spring.press} style={{ display: 'grid' }}><Icon n="check" size={15} sw={3} className="" /></motion.span>}</span>
          </Press>
        )
      })}
    </div>
  )
}
