import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { useApp } from './store'
import './styles.css'

// dev-only console handle, e.g. pickup.getState().sim
if (import.meta.env.DEV) (window as unknown as { pickup: typeof useApp }).pickup = useApp

// the service worker is what receives notifications when the app is closed
if ('serviceWorker' in navigator && !import.meta.env.DEV) void navigator.serviceWorker.register('./sw.js').catch(() => undefined)

// Keep the screen still when the keyboard opens: the app shrinks to the space above the keyboard
// and the page itself never scrolls, which is what iOS would otherwise do to reveal the field.
const vv = window.visualViewport
if (vv && matchMedia('(max-width: 760px)').matches) {
  const fit = () => {
    document.documentElement.style.setProperty('--vvh', `${Math.round(vv.height)}px`)
    if (window.scrollY || vv.offsetTop) window.scrollTo(0, 0)
  }
  vv.addEventListener('resize', fit); vv.addEventListener('scroll', fit)
  window.addEventListener('scroll', fit, { passive: true })
  fit()
}

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
