import { motion } from 'framer-motion'
import { useState } from 'react'
import { useApp, person } from '../store'
import { arrive } from '../lib/motion'
import { shareInvite } from '../share'
import { Icon, Press, StatusBar } from '../ui'

/** iMessage-style list of groups (D30). Tapping one switches to it; the app reopens the last one used.
 *  Starting a group and joining by code live here too. */
export default function Groups() {
  const { groups, group, chat, setGroup, pop, name, createGroup, joinGroup } = useApp()
  const [mode, setMode] = useState<'list' | 'new' | 'join'>(groups.length ? 'list' : 'new')
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const go = async () => {
    setBusy(true)
    const ok = mode === 'new' ? await createGroup(text) : await joinGroup(text.replace(/.*[?&]g=/, '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6))
    setBusy(false)
    if (ok) pop()
  }
  return (
    <div className="layer white">
      <div className="scroll">
        <StatusBar />
        <div className="between" style={{ padding: '4px 20px 0' }}>
          <Press className="iconbtn" aria-label="Back" onClick={() => mode !== 'list' && groups.length ? setMode('list') : pop()}><Icon n="back" size={20} /></Press>
          {mode === 'list' && <Press className="iconbtn" aria-label="Start or join a group" onClick={() => { setText(''); setMode('new') }}><Icon n="plus" size={20} /></Press>}
        </div>
        <h1 className="title" style={{ padding: '14px 24px 8px' }}>{mode === 'list' ? 'Groups' : mode === 'new' ? 'Start a group' : 'Join a group'}</h1>
        {mode === 'list' ? (
          <div className="col" style={{ padding: '0 12px 40px' }}>
            {groups.map((g, i) => {
              const last = (chat[g.id] ?? []).slice(-1)[0]
              const on = g.id === group
              return (
                <motion.div key={g.id} {...arrive} transition={{ ...arrive.transition, delay: 0.04 * i }}>
                  <Press className="group-row" style={{ background: on ? 'var(--tab-sel)' : 'transparent' }} onClick={() => { setGroup(g.id); pop() }}>
                    <span className="gav">
                      {(g.members.length ? g.members : ['me']).slice(0, 2).map((m, k) => <i key={m} style={{ transform: `translate(${k * 14 - 7}px, ${k * 12 - 6}px)` }}>{m === 'me' ? (name[0] ?? 'Y').toUpperCase() : person(m).initial}</i>)}
                    </span>
                    <span className="grow" style={{ textAlign: 'left', minWidth: 0 }}>
                      <span className="between"><b style={{ fontSize: 17 }}>{g.name}</b><span className="lbl" style={{ fontWeight: 400 }}>{g.members.length + 1} {g.members.length ? 'people' : 'person'}</span></span>
                      <span className="lbl" style={{ fontWeight: 400, display: 'block', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{last?.text ?? 'No runs yet'}</span>
                    </span>
                    {on && <span style={{ color: 'var(--a-text)' }}><Icon n="check" size={20} sw={2.4} /></span>}
                  </Press>
                </motion.div>
              )
            })}
            {groups.filter(g => g.id === group).map(g => (
              <Press key={g.id} className="btn soft" style={{ margin: '18px 12px 0', width: 'auto' }} onClick={() => shareInvite(g)}>Invite friends to {g.name}</Press>
            ))}
          </div>
        ) : (
          <div className="col" style={{ gap: 12, padding: '8px 24px 40px' }}>
            <p className="sub">{mode === 'new' ? 'Name it after the friends you ride with. You get an invite link to send them.' : 'Type the six-letter code from the invite, or paste the whole link.'}</p>
            <label className="field"><input value={text} onChange={e => setText(e.target.value)} autoFocus maxLength={mode === 'new' ? 30 : 200} placeholder={mode === 'new' ? 'dinner crew' : 'ABC234'} aria-label={mode === 'new' ? 'Group name' : 'Invite code'} autoCapitalize={mode === 'new' ? 'none' : 'characters'} onKeyDown={e => { if (e.key === 'Enter' && text.trim()) void go() }} /></label>
            <Press className="btn" disabled={busy || !text.trim()} onClick={() => void go()}>{busy ? 'One moment' : mode === 'new' ? 'Start the group' : 'Join'}</Press>
            <Press className="btn quiet" onClick={() => { setText(''); setMode(mode === 'new' ? 'join' : 'new') }}>{mode === 'new' ? 'I have an invite code' : 'Start a new group'}</Press>
          </div>
        )}
      </div>
    </div>
  )
}
