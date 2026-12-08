import { AnimatePresence, motion } from 'framer-motion'
import { useEffect, useState, type ReactNode } from 'react'
import { useApp } from '../store'
import { supa } from '../cloud'
import type { LL } from '../lib/geo'
import { SpotPicker } from './Spot'
import { arrive, spring } from '../lib/motion'
import { mmss } from '../lib/format'
import { AppIcon, Avatar, Icon, Press, Ring, Roll, StatusBar } from '../ui'

// D31, as a real app: name → pickup spot → your wait time → location → notifications → group.
// There is no phone number: the account is made on this phone when you give your name.
const STEPS = 6
const slide = {
  enter: (d: number) => ({ x: d > 0 ? 48 : -48, opacity: 0 }),
  center: { x: 0, opacity: 1 },
  exit: (d: number) => ({ x: d > 0 ? -48 : 48, opacity: 0 }),
}

export default function Onboarding() {
  const { boot, uid, name } = useApp()
  // someone who already has an account but never finished (closed the app mid-way) picks up after the name
  const [step, setStep] = useState(0)
  const [dir, setDir] = useState(1)
  const go = (n: number) => { setDir(n > step ? 1 : -1); setStep(n) }
  if (boot === 'loading') return <Splash />
  if (boot !== 'ready') return <Problem />
  if (step === 0) return <Welcome onNext={() => go(uid && name ? 2 : 1)} />
  const Body = [null, NameStep, SpotStep, WaitStep, LocationStep, NotifyStep, GroupStep][step]!
  return (
    <div className="layer white" style={{ display: 'flex', flexDirection: 'column' }}>
      <StatusBar />
      <div className="row" style={{ padding: '6px 24px 0', gap: 16 }}>
        <Press className="iconbtn" aria-label="Back" onClick={() => go(step - 1)}><Icon n="back" size={20} /></Press>
        <div className="prog"><motion.div initial={false} animate={{ width: `${(step / STEPS) * 100}%` }} transition={spring.nav} /></div>
      </div>
      <div style={{ position: 'relative', flex: 1 }}>
        <AnimatePresence initial={false} custom={dir} mode="popLayout">
          <motion.div key={step} custom={dir} variants={slide} initial="enter" animate="center" exit="exit"
            transition={{ x: spring.nav, opacity: { duration: 0.25 } }}
            style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', padding: '28px 24px calc(28px + env(safe-area-inset-bottom))', overflowY: 'auto' }}>
            <Body next={() => step === STEPS ? useApp.getState().finishOnboarding() : go(step + 1)} />
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  )
}

function Splash() {
  return <div className="layer blue on-a" style={{ display: 'grid', placeItems: 'center' }}><AppIcon size={96} /></div>
}

/** the app cannot reach its database: say which of the two reasons it is */
function Problem() {
  const { boot, bootError } = useApp()
  const text = boot === 'off' ? 'This build has no online service set up. Add the Supabase address and key to .env and rebuild.'
    : boot === 'schema' ? 'The database is not set up yet. Run supabase/pickup.sql once in the Supabase SQL editor, then reopen the app.'
    : `Pick Up could not load: ${bootError}`
  return (
    <div className="layer white" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 18, padding: 32, textAlign: 'center' }}>
      <AppIcon size={72} />
      <p className="sub">{text}</p>
      <Press className="btn" onClick={() => location.reload()}>Try again</Press>
    </div>
  )
}

function Q({ title, sub, children, cta, onCta, disabled, foot }: { title: string; sub?: string; children?: ReactNode; cta?: string; onCta?: () => void; disabled?: boolean; foot?: ReactNode }) {
  return (
    <>
      <h1 className="title">{title}</h1>
      {sub && <p className="sub" style={{ marginTop: 10 }}>{sub}</p>}
      <div className="col" style={{ gap: 12, marginTop: 28 }}>{children}</div>
      <div style={{ flex: 1, minHeight: 16 }} />
      {cta && <Press className="btn" disabled={disabled} onClick={onCta}>{cta}</Press>}
      {foot}
    </>
  )
}

// ---------- welcome: show the product moving, not a slogan ----------
const DEMO = [
  { t: "Maya's driving tonight", b: "You're 2nd. Be outside at 7:07." },
  { t: "Jordan's in", b: "You're next · 7 min." },
  { t: "Maya's outside", b: 'At your stop.' },
]
const IOS = /iPhone|iPad|iPod/.test(navigator.userAgent)
const STANDALONE = matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true

function Welcome({ onNext }: { onNext: () => void }) {
  const invite = useApp(s => s.invite)
  // on an iPhone in Safari, the app has to be on the Home Screen before the account is made:
  // the Home Screen copy keeps its own storage, so an account made in the browser would not follow it there
  const [install, setInstall] = useState(false)
  const begin = () => IOS && !STANDALONE ? setInstall(true) : onNext()
  const [k, setK] = useState(0)
  useEffect(() => { const id = setInterval(() => setK(v => (v + 1) % DEMO.length), 2600); return () => clearInterval(id) }, [])
  const seq = (i: number) => ({ ...arrive, transition: { ...arrive.transition, delay: 0.12 + i * 0.1 } })
  return (
    <div className="layer blue on-a welcome" style={{ display: 'flex', flexDirection: 'column', color: 'var(--on-a)' }}>
      <motion.div className="aura" animate={{ x: [0, 30, -10, 0], y: [0, 20, 40, 0] }} transition={{ duration: 18, repeat: Infinity, ease: 'easeInOut' }} />
      <StatusBar onA />
      <div className="col" style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: '0 28px', textAlign: 'center' }}>
        <motion.div {...seq(0)} style={{ borderRadius: 30, boxShadow: '0 30px 60px -24px rgba(8, 18, 120, .9), 0 0 0 1px rgba(255,255,255,.12)' }}>
          <AppIcon size={112} />
        </motion.div>
        <motion.h1 {...seq(1)} className="wordmark">Pick Up</motion.h1>
        <motion.div {...seq(2)} className="demo-stack">
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.div key={k} className="demo-nt" initial={{ y: -26, opacity: 0, scale: 0.94 }} animate={{ y: 0, opacity: 1, scale: 1 }} exit={{ y: 18, opacity: 0, scale: 0.94 }} transition={spring.banner}>
              <AppIcon size={34} />
              <div style={{ textAlign: 'left' }}><b>{DEMO[k].t}</b><span>{DEMO[k].b}</span></div>
            </motion.div>
          </AnimatePresence>
          <span className="demo-ghost" />
        </motion.div>
      </div>
      <motion.div className="col" style={{ gap: 10, padding: '0 24px 44px', position: 'relative' }} {...seq(3)}>
        {install ? (
          <>
            <div className="demo-nt" style={{ position: 'relative', flexDirection: 'column', alignItems: 'flex-start', gap: 6, padding: '16px 18px' }}>
              <b style={{ fontSize: 16 }}>Add Pick Up to your Home Screen first</b>
              <span style={{ fontSize: 15, lineHeight: 1.45 }}>1. Tap the Share button in Safari.<br />2. Choose Add to Home Screen.<br />3. Open Pick Up from your Home Screen{invite ? '. Your invite comes with it.' : '.'}</span>
              <span style={{ fontSize: 13, opacity: 0.7, lineHeight: 1.4 }}>Notifications only work from there, and your account stays on the Home Screen copy.</span>
            </div>
            <Press className="btn soft" onClick={onNext}>Continue in the browser instead</Press>
          </>
        ) : (
          <Press className="btn inv" onClick={begin}>{invite ? 'Join your friends' : 'Get started'}</Press>
        )}
      </motion.div>
    </div>
  )
}

type StepProps = { next: () => void }

function NameStep({ next }: StepProps) {
  const { name, uid, makeAccount, saveProfile } = useApp()
  const [v, setV] = useState(name)
  const [busy, setBusy] = useState(false)
  const go = async () => {
    setBusy(true)
    const ok = uid && name ? (await saveProfile({ name: v }), true) : await makeAccount(v)
    setBusy(false)
    if (ok) next()
  }
  return (
    <Q title="What do your friends call you?" sub="Shown on your stop. This also makes your account, which lives on this phone." cta={busy ? 'One moment' : 'Continue'} onCta={() => void go()} disabled={busy || !v.trim()}>
      <label className="field"><input value={v} onChange={e => setV(e.target.value)} autoFocus aria-label="Your name" maxLength={20} autoComplete="given-name" onKeyDown={e => { if (e.key === 'Enter' && v.trim() && !busy) void go() }} /></label>
    </Q>
  )
}

function SpotStep({ next }: StepProps) {
  const { spotLabel, spotLL, saveProfile } = useApp()
  const [v, setV] = useState<{ label: string; ll: LL | null }>({ label: spotLabel, ll: spotLL })
  return (
    <Q title="Where should drivers pick you up?" sub="Drivers see this pin on your stop. Only people in your groups can see it." cta="Continue" disabled={!v.ll} onCta={() => { void saveProfile({ spotLabel: v.label, spotLL: v.ll }); next() }}
      foot={<Press className="btn quiet" onClick={next}>Set it later</Press>}>
      <SpotPicker label={v.label} ll={v.ll} onChange={(label, ll) => setV({ label, ll })} />
    </Q>
  )
}

function WaitStep({ next }: StepProps) {
  const { waitLimit, set, saveProfile } = useApp()
  return (
    <Q title="When you drive, how long will you wait at a door?" sub="Riders see this as their window. Past it, their wait shows in red." cta="Continue" onCta={() => { void saveProfile({ waitLimit }); next() }}>
      <div className="cd pad col" style={{ alignItems: 'center', gap: 6, padding: '26px 20px' }}>
        <Ring size={150} stroke={10} value={waitLimit / 300}>
          <div className="col" style={{ alignItems: 'center' }}>
            <span className="tnum" style={{ fontSize: 44, fontWeight: 600, letterSpacing: '-.04em', lineHeight: 1 }}><Roll text={mmss(waitLimit)} /></span>
            <span className="lbl" style={{ marginTop: 4 }}>at each stop</span>
          </div>
        </Ring>
        <input className="slider" type="range" min={30} max={300} step={30} value={waitLimit} onChange={e => set({ waitLimit: +e.target.value })} aria-label="Wait at each stop" style={{ ['--p' as string]: `${((waitLimit - 30) / 270) * 100}%` }} />
        <div className="between" style={{ width: '100%' }}><span className="lbl" style={{ fontWeight: 400 }}>0:30</span><span className="lbl" style={{ fontWeight: 400 }}>5:00</span></div>
      </div>
    </Q>
  )
}

function LocationStep({ next }: StepProps) {
  const setLocation = useApp(s => s.setLocation)
  const [busy, setBusy] = useState(false)
  // the phone's own permission prompt appears here
  const allow = () => {
    if (!navigator.geolocation) { setLocation('never'); next(); return }
    setBusy(true)
    navigator.geolocation.getCurrentPosition(() => { setLocation('driving'); next() }, () => { setLocation('never'); next() }, { timeout: 15000 })
  }
  return (
    <Q title="Show the car on the map" sub="While you drive, everyone in the run sees the car move. Riders never share their location." cta={busy ? 'Waiting for your answer' : 'Allow location'} disabled={busy} onCta={allow}
      foot={<Press className="btn quiet" onClick={() => { setLocation('never'); next() }}>Not now</Press>}>
      <div className="cd pad row" style={{ gap: 14 }}>
        <span style={{ width: 48, height: 48, borderRadius: 24, background: '#EEF1FF', color: 'var(--a-text)', display: 'grid', placeItems: 'center', flex: 'none' }}><Icon n="car" size={24} /></span>
        <div><b style={{ fontSize: 16 }}>Only during a run you drive</b><div className="lbl" style={{ fontWeight: 400 }}>Stops when you arrive</div></div>
      </div>
      <p className="note">Pick Up is a web app, so it can only see the car while it is open on your screen. If you switch to your maps app, the group sees the planned times until you come back.</p>
    </Q>
  )
}

function NotifyStep({ next }: StepProps) {
  const { setNotifications, showToast } = useApp()
  const [busy, setBusy] = useState(false)
  const on = async () => {
    setBusy(true)
    const why = await setNotifications(true)
    setBusy(false)
    if (why) showToast(why)
    next()
  }
  return (
    <Q title="Notifications" sub="A nudge when it's time to get ready, when you're next, and when the car is outside." cta={busy ? 'One moment' : 'Turn on'} disabled={busy} onCta={() => void on()}
      foot={<Press className="btn quiet" onClick={next}>Not now</Press>}>
      <motion.div className="banner" style={{ position: 'relative', left: 0, right: 0, top: 0, cursor: 'default', background: '#F2F2F5' }} {...arrive} transition={{ ...arrive.transition, delay: 0.2 }}>
        <span className="app"><AppIcon size={38} /></span>
        <div className="grow"><b>Start getting ready</b><p>Maya picks you up in 15 min.</p></div>
      </motion.div>
      <LivePreview />
    </Q>
  )
}

/** what a rider's screen counts down to, on a loop (D39) */
function LivePreview() {
  const [m, setM] = useState(4)
  useEffect(() => { const id = setInterval(() => setM(x => (x <= 0 ? 4 : x - 1)), 1500); return () => clearInterval(id) }, [])
  const done = (4 - m) / 4
  return (
    <motion.div className="la-preview flare on-a" {...arrive} transition={{ ...arrive.transition, delay: 0.32 }}>
      <div className="between" style={{ fontSize: 13, color: 'var(--on-a-2)' }}><span>Maya's run</span><span>{m === 0 ? 'Outside now' : "You're next"}</span></div>
      <div className="tnum" style={{ fontSize: 32, fontWeight: 600, letterSpacing: '-.03em' }}><Roll text={m === 0 ? 'Here' : `${m} min`} /></div>
      <div className="la-track"><motion.i initial={false} animate={{ width: `${Math.max(0.08, done) * 100}%` }} transition={spring.ring} /></div>
    </motion.div>
  )
}

interface Peek { id: string; name: string; count: number; names: string[] }

function GroupStep({ next }: StepProps) {
  const { invite, joinGroup, createGroup, groups } = useApp()
  const [peek, setPeek] = useState<Peek | null | undefined>(invite ? undefined : null)
  const [mode, setMode] = useState<'new' | 'code'>('new')
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (!invite) return
    void supa.rpc('pickup_peek', { p_code: invite }).then(({ data }) => setPeek((data as Peek | null) ?? null))
  }, [invite])
  const run = async (f: () => Promise<boolean>) => { setBusy(true); const ok = await f(); setBusy(false); if (ok) next() }
  if (groups.length) return (
    <Q title={`You're in ${groups[0].name}`} sub="Ask for a ride or offer to drive from the Group tab." cta="Open Pick Up" onCta={next} />
  )
  if (peek === undefined) return <Q title="Finding your invite" />
  if (peek) {
    const others = peek.names.slice(0, 3)
    return (
      <Q title={`${others[0] ?? 'A friend'} invited you to ${peek.name}`} sub="Join to see the group's runs and ask for rides." cta={busy ? 'Joining' : `Join ${peek.name}`} disabled={busy} onCta={() => void run(() => joinGroup(invite!))}>
        <motion.div className="cd pad" {...arrive} transition={{ ...arrive.transition, delay: 0.2 }}>
          {/* the group's faces arrive one by one */}
          <div className="avs" style={{ paddingLeft: 8 }}>
            {[...peek.names.slice(0, 5).map(n => (n[0] ?? '?').toUpperCase()), ...(peek.count > 5 ? [`+${peek.count - 5}`] : [])].map((i, k) => (
              <motion.span key={k} style={{ display: 'flex' }} initial={{ scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ ...spring.press, delay: 0.35 + k * 0.06 }}><Avatar initial={i} /></motion.span>
            ))}
          </div>
          <div className="h2" style={{ marginTop: 14 }}>{peek.name}</div>
          <p className="lbl" style={{ marginTop: 4 }}>{others.join(', ')}{peek.count > others.length ? ` and ${peek.count - others.length} other${peek.count - others.length === 1 ? '' : 's'}` : ''}</p>
        </motion.div>
      </Q>
    )
  }
  const clean = text.replace(/.*[?&]g=/, '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6)
  return (
    <Q title={mode === 'new' ? 'Start your group' : 'Join a group'} sub={mode === 'new' ? 'Name it after the friends you ride with. You get a link to send them.' : 'Type the six-letter code from the invite, or paste the whole link.'}
      cta={busy ? 'One moment' : mode === 'new' ? 'Start the group' : 'Join'} disabled={busy || (mode === 'new' ? !text.trim() : clean.length < 6)}
      onCta={() => void run(() => mode === 'new' ? createGroup(text) : joinGroup(clean))}
      foot={<><Press className="btn quiet" onClick={() => { setText(''); setMode(mode === 'new' ? 'code' : 'new') }}>{mode === 'new' ? 'I have an invite code' : 'Start a new group instead'}</Press><Press className="btn quiet" onClick={next}>Skip for now</Press></>}>
      {invite && <p className="note">The invite code in your link did not match a group. Ask your friend to send it again.</p>}
      <label className="field"><input value={text} onChange={e => setText(e.target.value)} autoFocus maxLength={mode === 'new' ? 30 : 200} placeholder={mode === 'new' ? 'dinner crew' : 'ABC234'} aria-label={mode === 'new' ? 'Group name' : 'Invite code'} /></label>
    </Q>
  )
}
