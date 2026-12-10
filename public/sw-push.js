/* Payload-less Web Push receiver for Tazkiyah SW */
self.addEventListener('push', (event) => {
  event.waitUntil(
    (async () => {
      try {
        const sub = await self.registration.pushManager.getSubscription()
        const qs = sub ? `?endpoint=${encodeURIComponent(sub.endpoint)}` : ''
        const res = await fetch(`/api/v1/push/latest${qs}`)
        if (!res.ok) return
        const data = await res.json()
        await self.registration.showNotification(data.title || 'Tazkiyah', {
          body: data.body || '',
          icon: '/icons/icon-192.png',
          badge: '/icons/icon-192.png',
          data: { url: data.url || '/' },
        })
      } catch {
        // Ignore transient network failures
      }
    })(),
  )
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const targetUrl = (event.notification.data && event.notification.data.url) || '/'
  event.waitUntil(
    (async () => {
      const clientsList = await self.clients.matchAll({ type: 'window', includeUncontrolled: true })
      for (const client of clientsList) {
        if ('focus' in client) {
          await client.focus()
          if ('navigate' in client) {
            await client.navigate(targetUrl)
          }
          return
        }
      }
      await self.clients.openWindow(targetUrl)
    })(),
  )
})
