import { AnimatePresence, MotionConfig, motion } from 'framer-motion'
import { useEffect, useState, type ComponentType } from 'react'
import { useApp, type Layer, type Rect, type ScreenId, type Transition } from './store'
import { spring } from './lib/motion'
import { AppIcon } from './ui'
import Onboarding from './screens/Onboarding'
import Tabs from './screens/Tabs'
import Setup from './screens/Setup'
import Plan from './screens/Plan'
import { DriverLive, RiderLive } from './screens/Live'
import Splits from './screens/Splits'
import Arrived from './screens/Arrived'
import Groups from './screens/Groups'
import Spot from './screens/Spot'

const SCREENS: Record<ScreenId, ComponentType> = {
  onboarding: Onboarding, tabs: Tabs, setup: Setup, plan: Plan, driver: DriverLive, rider: RiderLive,
  splits: Splits, arrived: Arrived, groups: Groups, spot: Spot,
}

type Target = Record<string, unknown>
const enterFrom: Record<Transition, Target> = {
  push: { x: '100%' }, sheet: { y: '100%' }, fade: { opacity: 0, scale: 1.03 }, expand: { opacity: 0 },
}
const settled: Target = { x: 0, y: 0, scale: 1, opacity: 1, borderRadius: 0 }
const underneath: Record<Transition, Target> = {
  push: { x: '-28%', y: 0, scale: 1, opacity: 1 },
  sheet: { x: 0, y: 12, scale: 0.92, opacity: 1, borderRadius: 40 },
  fade: settled, expand: settled,
}
const exitTo: Record<Transition, Target> = {
  push: { x: '100%' }, sheet: { y: '100%' }, fade: { opacity: 0, scale: 0.98 }, expand: { opacity: 0, scale: 0.96 },
}
const timing = (tr: Transition) => tr === 'expand' ? spring.expand : tr === 'sheet' ? spring.sheet : tr === 'fade' ? { duration: 0.42, ease: [0.22, 1, 0.36, 1] } : spring.nav

const inset = (r: Rect, rad: number) => `inset(${r.t}px ${r.r}px ${r.b}px ${r.l}px round ${rad}px)`
const FULL = 'inset(0px 0px 0px 0px round 0px)'

function LayerView({ l, depth, top }: { l: Layer; depth: number; top: Transition }) {
  const Screen = SCREENS[l.id]
  const isSheet = l.tr === 'sheet'
  // card-to-screen: the new screen grows out of the card's rectangle and shrinks back into it
  const grow = l.tr === 'expand' && l.from
  const initial = grow ? { clipPath: inset(l.from!, 24) } : enterFrom[l.tr]
  const final = grow ? { ...settled, clipPath: FULL } : isSheet ? { ...settled, borderRadius: 38 } : settled
  // on the way back, the screen lands on the card and fades out over its last stretch so the card takes over
  const exit = grow
    ? { clipPath: inset(l.from!, 24), opacity: [1, 1, 0], transition: { clipPath: spring.expand, opacity: { duration: 0.55, times: [0, 0.6, 1] } } }
    : exitTo[l.tr]
  return (
    <motion.div
      className={'layer' + (isSheet ? ' white' : '')}
      style={{ zIndex: 10, visibility: depth > 1 ? 'hidden' : 'visible', ...(isSheet ? { top: 'max(58px, calc(env(safe-area-inset-top) + 12px))', borderRadius: '38px 38px 0 0' } : {}) }}
      initial={initial as never}
      animate={(depth === 0 ? final : underneath[top]) as never}
      exit={exit as never}
      transition={timing(depth === 0 ? l.tr : top)}
    >
      <Screen />
      <motion.div className="dim" initial={false}
        animate={{ opacity: depth === 0 ? 0 : top === 'sheet' ? 0.28 : top === 'push' ? 0.1 : 0 }} transition={timing(top)} />
    </motion.div>
  )
}

function Banners() {
  const { banners, dismissBanner, sim, stack, push } = useApp()
  const b = banners[0]
  useEffect(() => {
    if (!b) return
    const id = setTimeout(() => dismissBanner(b.id), 5200)
    return () => clearTimeout(id)
  }, [b, dismissBanner])
  const open = () => {
    if (!b) return
    dismissBanner(b.id)
    const topId = stack[stack.length - 1].id
    if (b.run && sim && sim.id === b.run && sim.status !== 'arrived' && topId === 'tabs') push(sim.role === 'rider' ? 'rider' : 'driver', 'push')
  }
  return (
    <AnimatePresence>
      {b && (
        <motion.div key={b.id} className="banner" role="status" onClick={open}
          initial={{ y: -150, scale: 0.94 }} animate={{ y: 0, scale: 1 }} exit={{ y: -150, opacity: 0.4 }} transition={spring.banner}
          drag="y" dragConstraints={{ top: 0, bottom: 0 }} dragElastic={{ top: 0.6, bottom: 0.1 }}
          onDragEnd={(_, info) => { if (info.offset.y < -24) dismissBanner(b.id) }}>
          <span className="app"><AppIcon size={38} /></span>
          <div className="grow"><div className="between"><b>{b.title}</b><span className="when">now</span></div><p>{b.body}</p></div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

function Toast() {
  const toast = useApp(s => s.toast)
  return (
    <AnimatePresence>
      {toast && <motion.div key={toast} className="toast" initial={{ opacity: 0, y: 16, x: '-50%' }} animate={{ opacity: 1, y: 0, x: '-50%' }} exit={{ opacity: 0, y: 8, x: '-50%' }} transition={spring.banner}>{toast}</motion.div>}
    </AnimatePresence>
  )
}

/** scale the phone down on short desktop windows; full-bleed on phones */
function useFit() {
  const [k, setK] = useState(1)
  useEffect(() => {
    const fit = () => setK(innerWidth <= 760 ? 1 : Math.min(1, (innerHeight - 32) / 868))
    fit(); addEventListener('resize', fit)
    return () => removeEventListener('resize', fit)
  }, [])
  return k
}

export default function App() {
  const stack = useApp(s => s.stack)
  const online = useApp(s => s.online)
  const k = useFit()
  // open the account and the live connection once, then move the clock twice a second
  useEffect(() => {
    void useApp.getState().start()
    const id = setInterval(() => useApp.getState().tick(), 500)
    return () => clearInterval(id)
  }, [])
  const top = stack[stack.length - 1].tr
  // the strip behind the iPhone's clock takes the colour of whatever screen is under it
  const tab = useApp(s => s.tab)
  useEffect(() => {
    if (innerWidth > 760) return
    const paint = () => {
      let el = document.elementFromPoint(innerWidth / 2, 2) as HTMLElement | null, c = ''
      for (; el && !c; el = el.parentElement) {
        const cs = getComputedStyle(el)
        if (cs.backgroundImage.includes('gradient')) c = '#4562FF'
        else if (cs.backgroundColor && !/rgba\(.*, 0\)|transparent/.test(cs.backgroundColor)) c = cs.backgroundColor
      }
      if (!c) return
      document.body.style.backgroundColor = c
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', c)
    }
    const a = setTimeout(paint, 60), b = setTimeout(paint, 450)
    return () => { clearTimeout(a); clearTimeout(b) }
  }, [stack, tab])
  return (
    <MotionConfig reducedMotion="user">
      <div className="stage">
        <div className="device" style={k < 1 ? { transform: `scale(${k})`, margin: `${(868 * (k - 1)) / 2}px ${(414 * (k - 1)) / 2}px` } : undefined}>
          <div className="screen">
            <div className="island" />
            <AnimatePresence initial={false}>
              {stack.map((l, i) => <LayerView key={l.key} l={l} depth={stack.length - 1 - i} top={top} />)}
            </AnimatePresence>
            {!online && <span className="offline" role="status">Reconnecting</span>}
            <Banners />
            <Toast />
          </div>
        </div>
      </div>
    </MotionConfig>
  )
}
