// The app's clock. Screens work in seconds since local midnight of the day the app opened
// (so 7:30 PM = 19 * 3600 + 30 * 60, and tomorrow 1 AM = 25 * 3600); the database stores real timestamps.
const d0 = new Date()
export const BASE = new Date(d0.getFullYear(), d0.getMonth(), d0.getDate()).getTime()

/** a timestamp from the database, as seconds on the app's clock */
export const sod = (iso: string | null | undefined) => iso ? (new Date(iso).getTime() - BASE) / 1000 : undefined
/** seconds on the app's clock, as a timestamp for the database */
export const iso = (s: number) => new Date(BASE + s * 1000).toISOString()
export const nowSod = () => (Date.now() - BASE) / 1000

const pad = (n: number) => String(n).padStart(2, '0')
/** the local calendar day of a timestamp, e.g. 2026-12-08 */
export const dayKey = (t: string | number | Date) => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` }
export const todayKey = () => dayKey(Date.now())
const WD = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const MO = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const noon = (key: string) => new Date(key + 'T12:00:00')
/** Today, Yesterday, a weekday within the last week, otherwise a date */
export function dayLabel(key: string) {
  const days = Math.round((noon(todayKey()).getTime() - noon(key).getTime()) / 86400000)
  if (days === 0) return 'Today'
  if (days === 1) return 'Yesterday'
  if (days === -1) return 'Tomorrow'
  const d = noon(key)
  return days > 0 && days < 7 ? WD[d.getDay()] : `${MO[d.getMonth()]} ${d.getDate()}`
}
export const longDay = (key: string) => { const d = noon(key); return `${WD[d.getDay()]}, ${MO[d.getMonth()]} ${d.getDate()}` }
/** Monday to Sunday of this week: [short name, day of month, key] */
export function thisWeek(): [string, number, string][] {
  const t = noon(todayKey()), mon = new Date(t); mon.setDate(t.getDate() - ((t.getDay() + 6) % 7))
  return Array.from({ length: 7 }, (_, i) => { const d = new Date(mon); d.setDate(mon.getDate() + i); return [WD[d.getDay()].slice(0, 3), d.getDate(), dayKey(d)] })
}
/** "Tonight", "Today", "Tomorrow" or a weekday, for a time on the app's clock */
export function whenWord(s: number) {
  const key = dayKey(BASE + s * 1000), label = dayLabel(key)
  if (label !== 'Today') return label
  return ((s % 86400) + 86400) % 86400 >= 17 * 3600 ? 'Tonight' : 'Today'
}
export const isPM = (s: number) => ((s % 86400) + 86400) % 86400 >= 12 * 3600
