import { AnimatePresence, motion, type HTMLMotionProps } from 'framer-motion'
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { spring, press } from './lib/motion'
import { clock } from './lib/format'
import { useApp } from './store'

// ---------- icons (stroke, 24 grid) ----------
const P: Record<string, ReactNode> = {
  home: <path d="M4 10.5 12 4l8 6.5V20h-5v-6h-6v6H4z" />,
  stats: <path d="M5 20v-8M12 20V5M19 20v-9" />,
  you: <><circle cx="12" cy="8" r="3.5" /><path d="M5 20c1.2-3.6 3.8-5.5 7-5.5s5.8 1.9 7 5.5" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  car: <><path d="M3.5 16.5v-4.6l1.9-4.5A2 2 0 0 1 7.2 6.2h9.6a2 2 0 0 1 1.8 1.2l1.9 4.5v4.6" /><path d="M3.5 12h17M3.5 16.5h17M6 16.5V19M18 16.5V19" /></>,
  pin: <><path d="M12 21s-6-5.6-6-10.5a6 6 0 0 1 12 0C18 15.4 12 21 12 21z" /><circle cx="12" cy="10.5" r="2.2" /></>,
  back: <path d="M15 5l-7 7 7 7" />,
  down: <path d="M5 9l7 7 7-7" />,
  x: <path d="M6 6l12 12M18 6 6 18" />,
  clock: <><circle cx="12" cy="12" r="8" /><path d="M12 8v4.5l3 2" /></>,
  flag: <path d="M5 21V4M5 4h11l-2 4 2 4H5" />,
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  bell: <><path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z" /><path d="M10 20.5a2.2 2.2 0 0 0 4 0" /></>,
  nav: <path d="M4 11.5 20 4l-7.5 16-2-6.5z" />,
  bolt: <path d="M13 2 5 13h6l-1.5 9L18 10.5h-6z" />,
  slow: <path d="M6 3h12M6 21h12M7 3c0 6 10 6 10 9s-10 3-10 9M17 3c0 6-10 6-10 9s10 3 10 9" />,
  grip: <path d="M9 7h.01M15 7h.01M9 12h.01M15 12h.01M9 17h.01M15 17h.01" />,
  search: <><circle cx="11" cy="11" r="6.5" /><path d="M16 16l4 4" /></>,
  share: <><path d="M12 15V4M8 8l4-4 4 4" /><path d="M5 12v7h14v-7" /></>,
  up: <><path d="M7 10.5V20H4.5V10.5z" /><path d="M7 10.5l3.6-6.3c1.4 0 2.4 1 2.4 2.4v3.4h4.9a2 2 0 0 1 2 2.3l-1.1 6.4a2 2 0 0 1-2 1.7H7" /></>,
  right: <path d="M9 5l7 7-7 7" />,
  users: <><circle cx="9" cy="8.5" r="3.2" /><path d="M3.5 19c.9-3.2 3-4.8 5.5-4.8s4.6 1.6 5.5 4.8" /><circle cx="16.5" cy="9.5" r="2.6" /><path d="M16 14.4c2.2.2 3.8 1.6 4.5 4.6" /></>,
  sort: <path d="M7 5v14M4 16l3 3 3-3M17 19V5M14 8l3-3 3 3" />,
  chat: <path d="M6.5 18.5 4 20.5V7.5A2.5 2.5 0 0 1 6.5 5h11A2.5 2.5 0 0 1 20 7.5v8.5a2.5 2.5 0 0 1-2.5 2.5z" />,
  send: <path d="M12 19V5M6 11l6-6 6 6" />,
}
export function Icon({ n, size = 22, sw = 1.8, className = 'ico', flip }: { n: keyof typeof P | string; size?: number; sw?: number; className?: string; flip?: boolean }) {
  return (
    <svg className={className} width={size} height={size} style={flip ? { transform: 'scale(1,-1)' } : undefined} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth={n === 'grip' ? 3.2 : sw} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{P[n]}</svg>
  )
}

// ---------- pressable ----------
export function Press({ children, className, ...rest }: HTMLMotionProps<'button'>) {
  return <motion.button className={className} {...press} {...rest}>{children}</motion.button>
}

// ---------- rolling text: each changed character rolls up ----------
export function Roll({ text, className }: { text: string; className?: string }) {
  const chars = text.split('')
  return (
    <span className={'roll ' + (className ?? '')} aria-label={text}>
      {chars.map((ch, i) => (
        <span className="rc" key={chars.length - i} aria-hidden="true">
          <AnimatePresence initial={false} mode="popLayout">
            <motion.span key={ch} initial={{ y: '70%', opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: '-70%', opacity: 0 }} transition={spring.roll}>
              {ch === ' ' ? ' ' : ch}
            </motion.span>
          </AnimatePresence>
        </span>
      ))}
    </span>
  )
}

// ---------- ring ----------
export function Ring({ size, stroke, value, over = 0, color = 'var(--a)', track = '#EDEDF0', overColor = 'var(--over)', children }:
  { size: number; stroke: number; value: number; over?: number; color?: string; track?: string; overColor?: string; children?: ReactNode }) {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r, v = Math.max(0, Math.min(1, value))
  const o = Math.max(0, Math.min(1 - v, over))
  return (
    <div className="ring" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} strokeWidth={stroke} style={{ stroke: track }} />
        <motion.circle cx={size / 2} cy={size / 2} r={r} strokeWidth={stroke} style={{ stroke: color }}
          strokeDasharray={`${c} ${c}`} initial={false} animate={{ strokeDashoffset: c * (1 - v), opacity: v > 0.003 ? 1 : 0 }} transition={spring.ring} />
        <motion.circle cx={size / 2} cy={size / 2} r={r} strokeWidth={stroke} style={{ stroke: overColor }}
          initial={false} animate={{ strokeDasharray: `${o * c} ${c}`, strokeDashoffset: -v * c, opacity: o > 0.003 ? 1 : 0 }} transition={spring.ring} />
      </svg>
      <div className="in">{children}</div>
    </div>
  )
}

// ---------- status bar ----------
export function StatusBar({ onA }: { onA?: boolean }) {
  const now = useApp(s => Math.floor(s.now / 60))
  return <div className={'sb' + (onA ? ' on-a' : '')}><span className="tnum">{clock(now * 60)}</span><i /></div>
}

// ---------- pickup timeline ----------
export interface TlRow { key: string; name: string; detail: string; value: string; state: 'done' | 'me' | 'up' | 'end' | 'end-done' }
export function Timeline({ rows }: { rows: TlRow[] }) {
  return (
    <div className="tl">
      {rows.map(r => (
        <motion.div key={r.key} layout transition={spring.nav}
          className={'tli' + (r.state === 'done' || r.state === 'end-done' ? ' done' : '') + (r.state === 'me' ? ' me' : '') + (r.state.startsWith('end') ? ' end' : '')}>
          <span className="dot">{(r.state === 'done' || r.state === 'end-done') && <Icon n="check" size={14} sw={3} className="" />}</span>
          <div className="cd">
            <span className="nm">{r.name}<small>{r.detail}</small></span>
            <span className="vl tnum"><Roll text={r.value} /></span>
          </div>
        </motion.div>
      ))}
    </div>
  )
}

// ---------- floating tab bar + start button ----------
export function TabBar() {
  const { tab, setTab, composing, set } = useApp()
  const tabs: [typeof tab, string, string][] = [['group', 'Group', 'home'], ['stats', 'Stats', 'stats'], ['you', 'You', 'you']]
  return (
    <>
      <div className="fade-bottom" />
      <div className="tabbar">
        <AnimatePresence initial={false} mode="popLayout">
          {!composing && (
            <motion.div key="bar" className="pillbar" initial={{ opacity: 0, scale: 0.92 }} animate={{ opacity: 1, scale: 1, transition: { ...spring.sheet, delay: 0.1 } }} exit={{ opacity: 0, scale: 0.92 }} transition={spring.sheet}>
              {tabs.map(([id, label, ic]) => (
                <motion.button key={id} className={'tb' + (tab === id ? ' on' : '')} onClick={() => setTab(id)} {...press}>
                  {tab === id && <motion.span layoutId="tab-sel" className="sel" transition={spring.nav} />}
                  <Icon n={ic} size={22} />{label}
                </motion.button>
              ))}
            </motion.div>
          )}
        </AnimatePresence>
        {/* the message button grows over the tab bar into the chat box (D34) */}
        <motion.div layout className={'fab' + (composing ? ' open' : '')} transition={spring.sheet} style={{ borderRadius: 34 }}>
          {composing
            ? <Composer close={() => set({ composing: false })} />
            : <Press layout className="fab-in" aria-label="Message the group" onClick={() => set({ composing: true, tab: 'group', day: null })}><Icon n="chat" size={25} sw={2} /></Press>}
        </motion.div>
      </div>
    </>
  )
}

function Composer({ close }: { close: () => void }) {
  const sendMessage = useApp(s => s.sendMessage)
  const [text, setText] = useState('')
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => { const id = setTimeout(() => ref.current?.focus({ preventScroll: true }), 180); return () => clearTimeout(id) }, [])
  const send = () => { if (!text.trim()) return; sendMessage(text); setText('') }
  return (
    <motion.div layout className="composer" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ opacity: { delay: 0.12, duration: 0.2 } }}>
      <Press className="iconbtn" style={{ boxShadow: 'none', background: 'var(--canvas)', width: 44, height: 44, flex: 'none' }} aria-label="Close" onClick={close}><Icon n="x" size={18} /></Press>
      <input ref={ref} value={text} onChange={e => setText(e.target.value)} placeholder="Message" aria-label="Message the group"
        onKeyDown={e => { if (e.key === 'Enter') send(); if (e.key === 'Escape') close() }}
        onBlur={() => { if (!text.trim()) setTimeout(close, 120) }} />
      <AnimatePresence>
        {text.trim() && (
          <motion.button className="send" aria-label="Send" onMouseDown={e => e.preventDefault()} onClick={send}
            initial={{ scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.4, opacity: 0 }} transition={spring.press}>
            <Icon n="send" size={20} sw={2.4} />
          </motion.button>
        )}
      </AnimatePresence>
    </motion.div>
  )
}

export function Avatar({ initial, me, lg }: { initial: string; me?: boolean; lg?: boolean }) {
  return <span className={'av' + (me ? ' me' : '') + (lg ? ' lg' : '')}>{initial}</span>
}

// ---------- app icon (D26), mirrored from the Figma component "App icon · Pick Up" (Paul's edit: spacing + smile).
// The smile is stroked with the background's own gradients in icon space, so it reads as a cut-out.
export function AppIcon({ size = 88 }: { size?: number }) {
  const id = useId().replace(/:/g, '')
  return (
    <svg width={size} height={size} viewBox="0 0 120 120" role="img" aria-label="Pick Up" style={{ display: 'block', flex: 'none' }}>
      <defs>
        <linearGradient id={`bg${id}`} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="120"><stop stopColor="#7E93FF" /><stop offset=".42" stopColor="#3D5BFF" /><stop offset="1" stopColor="#1C34E4" /></linearGradient>
        <radialGradient id={`vi${id}`} gradientUnits="userSpaceOnUse" cx="66" cy="129.6" r="74.4"><stop stopColor="#B49BFF" stopOpacity=".9" /><stop offset="1" stopColor="#B49BFF" stopOpacity="0" /></radialGradient>
        <radialGradient id={`gl${id}`} gradientUnits="userSpaceOnUse" cx="33.6" cy="-6" r="102"><stop stopColor="#fff" stopOpacity=".5" /><stop offset=".6" stopColor="#fff" stopOpacity="0" /></radialGradient>
        <linearGradient id={`gf${id}`} gradientUnits="userSpaceOnUse" x1="0" y1="22" x2="0" y2="101"><stop stopColor="#FFFFFF" /><stop offset="1" stopColor="#EEF1FF" /></linearGradient>
        <filter id={`ish${id}`} x="-40%" y="-60%" width="180%" height="220%"><feComponentTransfer in="SourceAlpha"><feFuncA type="table" tableValues="1 0" /></feComponentTransfer><feGaussianBlur stdDeviation=".75" /><feOffset dy="1.2" result="sh" /><feFlood floodColor="#0A1890" floodOpacity=".38" /><feComposite in2="sh" operator="in" /><feComposite in2="SourceAlpha" operator="in" result="inner" /><feMerge><feMergeNode in="SourceGraphic" /><feMergeNode in="inner" /></feMerge></filter>
        <clipPath id={`cl${id}`}><rect width="120" height="120" rx="27.6" /></clipPath>
        <filter id={`rim${id}`} x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="2.9" /></filter>
        <filter id={`sh${id}`} x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="0" dy="2.16" stdDeviation="2.16" floodColor="#0A1890" floodOpacity=".38" /></filter>
      </defs>
      <g clipPath={`url(#cl${id})`}>
        <rect width="120" height="120" fill={`url(#bg${id})`} /><rect width="120" height="120" fill={`url(#vi${id})`} /><rect width="120" height="120" fill={`url(#gl${id})`} />
        <rect x="2.2" y="2.2" width="115.6" height="115.6" rx="25.8" fill="none" stroke="#fff" strokeOpacity=".6" strokeWidth="4.1" filter={`url(#rim${id})`} />
      </g>
      <path transform="translate(29.68 19.84)" d="M33.1208 2.16003C49.0263 2.16029 61.9205 15.0543 61.9206 30.9598C61.9206 46.8655 49.0264 59.7594 33.1208 59.7596C29.3011 59.7596 25.6555 59.0143 22.32 57.6639V72.16C22.32 77.1306 18.2906 81.16 13.32 81.16C8.34945 81.16 4.32001 77.1306 4.32001 72.16V33.6678C4.32001 33.3262 4.33864 32.9924 4.37177 32.6669C4.33875 32.1021 4.32001 31.5329 4.32001 30.9598C4.32011 15.0541 17.2151 2.16003 33.1208 2.16003ZM33.1208 14.66C26.8247 14.66 21.7204 19.7644 21.7204 26.0604C21.7206 32.3563 26.8249 37.4598 33.1208 37.4598C39.4165 37.4596 44.52 32.3561 44.5202 26.0604C44.5202 19.7645 39.4166 14.6603 33.1208 14.66Z" fill={`url(#gf${id})`} filter={`url(#sh${id})`} />
      <g fill="none" strokeWidth="3" strokeLinecap="round" filter={`url(#ish${id})`}>
        <path d="M69.000 63.678C73.521 72.307 77.598 69.855 79.072 67.551" stroke={`url(#bg${id})`} /><path d="M69.000 63.678C73.521 72.307 77.598 69.855 79.072 67.551" stroke={`url(#vi${id})`} /><path d="M69.000 63.678C73.521 72.307 77.598 69.855 79.072 67.551" stroke={`url(#gl${id})`} />
      </g>
    </svg>
  )
}
