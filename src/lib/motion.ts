// Motion presets. D21 (approved): overshoot only on arrival and press release.
// Navigation and sheet springs are new here and still need Paul's sign-off (see design/system.md).
import type { Transition } from 'framer-motion'

export const ease = {
  out: [0.22, 1, 0.36, 1] as [number, number, number, number],
  pop: [0.34, 1.45, 0.55, 1] as [number, number, number, number],
}

export const spring = {
  /** push / pop between screens: iOS-like, no visible bounce */
  nav: { type: 'spring', stiffness: 360, damping: 40, mass: 1 } as Transition,
  /** sheets and the card-to-screen expand */
  sheet: { type: 'spring', stiffness: 300, damping: 34, mass: 1 } as Transition,
  /** card grows into a full screen (app-store style) */
  expand: { type: 'spring', stiffness: 230, damping: 30, mass: 1 } as Transition,
  /** press release: small overshoot (D21) */
  press: { type: 'spring', stiffness: 600, damping: 26 } as Transition,
  /** numbers rolling */
  roll: { type: 'spring', stiffness: 520, damping: 40 } as Transition,
  /** rings filling */
  ring: { type: 'spring', stiffness: 120, damping: 24 } as Transition,
  /** banners dropping in */
  banner: { type: 'spring', stiffness: 420, damping: 30 } as Transition,
}

/** New items rise 12px and settle with a small overshoot (D21). */
export const arrive = {
  initial: { opacity: 0, y: 12, scale: 0.97 },
  animate: { opacity: 1, y: 0, scale: 1 },
  transition: { duration: 0.48, ease: ease.pop },
}

export const press = { whileTap: { scale: 0.96 }, transition: spring.press }
