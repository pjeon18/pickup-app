const pad = (n: number) => String(n).padStart(2, '0')

export const clock = (sec: number) => {
  const s = ((Math.floor(sec) % 86400) + 86400) % 86400
  const h = Math.floor(s / 3600) % 12 || 12
  return `${h}:${pad(Math.floor(s / 60) % 60)}`
}
export const clockSec = (sec: number) => `${clock(sec)}:${pad(((Math.floor(sec) % 60) + 60) % 60)}`
export const mmss = (v: number) => { const a = Math.round(Math.abs(v)); return `${Math.floor(a / 60)}:${pad(a % 60)}` }
export const signed = (v: number) => Math.round(v) === 0 ? '±0:00' : (v > 0 ? '+' : '−') + mmss(v)
export const mins = (v: number) => Math.max(1, Math.round(v / 60))
export const tone = (v: number) => Math.round(v) > 0 ? 'lose' : Math.round(v) < 0 ? 'gain' : ''
export const at = (h: number, m: number) => h * 3600 + m * 60
export const ordinal = (n: number) => n + (n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th')
/** how far off a time was: seconds under a minute, minutes after */
export const off = (v: number) => { const a = Math.abs(v); return a < 60 ? `${Math.round(a)} s` : `${mins(a)} min` }
