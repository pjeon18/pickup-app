import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { useApp } from './store'
import './styles.css'

// dev-only console handle, e.g. pickup.getState().sim
if (import.meta.env.DEV) (window as unknown as { pickup: typeof useApp }).pickup = useApp

// the service worker is what receives notifications when the app is closed
if ('serviceWorker' in navigator && !import.meta.env.DEV) void navigator.serviceWorker.register('./sw.js').catch(() => undefined)

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
