// Pick Up's service worker: it shows a notification when a push arrives, and opens the app when one is tapped.
// It caches nothing, so a new version of the app is never held back by an old copy.
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()))
self.addEventListener('push', e => {
  let d = {}
  try { d = e.data ? e.data.json() : {} } catch { d = { body: e.data ? e.data.text() : '' } }
  e.waitUntil(self.registration.showNotification(d.title || 'Pick Up', { body: d.body || '', icon: 'icon-192.png', badge: 'icon-192.png' }))
})
self.addEventListener('notificationclick', e => {
  e.notification.close()
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(cs => cs.length ? cs[0].focus() : self.clients.openWindow(self.registration.scope)))
})
