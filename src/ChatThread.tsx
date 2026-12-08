import { AnimatePresence, motion } from 'framer-motion'
import { Fragment, useState } from 'react'
import { useApp, person, type ChatItem, type Reaction } from './store'
import { dayLabel } from './lib/time'
import { spring } from './lib/motion'
import { Icon, Press, Roll } from './ui'

const initial = (who: string, me: string) => who === 'me' ? (me[0] ?? 'Y').toUpperCase() : person(who).initial

/** The group chat: run moments, each stop open to a thumbs up or down from everyone (D29), plus typed messages (D34).
 *  With a day picked, only that day; otherwise everything, with a divider at each new day. */
export function ChatThread({ group, day }: { group: string; day?: string | null }) {
  const { chat, name, reactTo } = useApp()
  const all = chat[group] ?? []
  const items = day ? all.filter(c => c.day === day) : all
  return (
    <div className="col" style={{ gap: 10 }}>
      {items.length === 0 && <p className="lbl" style={{ fontWeight: 400, padding: '4px 4px 0' }}>{day ? 'Nothing was said that day.' : 'Nothing yet. Runs post here as they happen, and anyone can type.'}</p>}
      <AnimatePresence initial={false}>
        {items.map((c, i) => (
          <Fragment key={c.id}>
            {!day && c.day !== items[i - 1]?.day && <motion.div layout className="chat-day">{dayLabel(c.day)}</motion.div>}
            <Row c={c} me={name} react={r => reactTo(group, c.id, r)} />
          </Fragment>
        ))}
      </AnimatePresence>
    </div>
  )
}

function Row({ c, me, react }: { c: ChatItem; me: string; react: (r: Reaction) => void }) {
  const mine = c.who === 'me'
  // a tap that turns a reaction on sends a few small thumbs floating up (D39)
  const [bursts, setBursts] = useState<{ id: number; r: Reaction }[]>([])
  const tap = (r: Reaction) => {
    if (c.mine !== r) {
      const id = Date.now()
      setBursts(b => [...b, { id, r }])
      setTimeout(() => setBursts(b => b.filter(x => x.id !== id)), 900)
    }
    react(r)
  }
  return (
    <motion.div layout className="chat-row" style={{ flexDirection: mine ? 'row-reverse' : 'row' }}
      initial={{ opacity: 0, y: 14, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={spring.sheet}>
      <span className={'av' + (mine ? ' me' : '')} style={{ marginLeft: 0, width: 32, height: 32, flex: 'none', alignSelf: 'flex-end', border: 0 }}>{initial(c.who, me)}</span>
      {/* typed messages are bubbles (white, or Cobalt when yours); app statuses are flat tinted cards, red when over the driver's wait (D38) */}
      <div className={'bubble' + (c.msg ? ' msg' + (mine ? ' mine' : '') : ' status' + (c.over ? ' late' : ''))}>
        {c.msg ? <span className="say">{c.text}</span> : <b>{c.icon && <Icon n={c.icon} size={16} sw={2.2} />}{c.text}</b>}
        {!c.msg && <span className="meta">{c.meta}</span>}
        {c.stop && (
          <div className="taps">
            {(['up', 'down'] as Reaction[]).map(r => {
              const who = c.reactions[r], on = c.mine === r
              return (
                <Press key={r} className={'tap ' + r + (on ? ' on' : '')} onClick={() => tap(r)} aria-pressed={on} aria-label={r === 'up' ? 'Thumbs up' : 'Thumbs down'}>
                  <motion.span key={on ? 'on' : 'off'} initial={{ scale: on ? 0.6 : 1, rotate: on ? -12 : 0 }} animate={{ scale: 1, rotate: 0 }} transition={spring.press} style={{ display: 'grid' }}>
                    <Icon n="up" size={16} sw={1.8} flip={r === 'down'} />
                  </motion.span>
                  <Roll text={String(who.length)} />
                  {bursts.filter(b => b.r === r).map(b => (
                    <span key={b.id} className="burst" aria-hidden="true">
                      {[-1, 0, 1].map(k => (
                        <motion.span key={k} initial={{ x: 0, y: 0, opacity: 0.9, scale: 0.6 }} animate={{ x: k * 16, y: -34 - (1 - Math.abs(k)) * 14, opacity: 0, scale: 1 }}
                          transition={{ duration: 0.75, ease: [0.16, 1, 0.3, 1], delay: Math.abs(k) * 0.05 }}>
                          <Icon n="up" size={14} sw={2} flip={r === 'down'} />
                        </motion.span>
                      ))}
                    </span>
                  ))}
                  <span className="who">
                    <AnimatePresence initial={false}>
                      {who.slice(-3).map(p => (
                        <motion.i key={p} initial={{ scale: 0, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0, opacity: 0 }} transition={spring.press}>{initial(p, me)}</motion.i>
                      ))}
                    </AnimatePresence>
                  </span>
                </Press>
              )
            })}
          </div>
        )}
      </div>
    </motion.div>
  )
}
