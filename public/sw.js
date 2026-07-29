const CACHE = 'tidyscore-v2'
const SHELL = ['./index.html', './manifest.webmanifest', './icon.svg']

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(SHELL)))
  self.skipWaiting()
})

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys()
    const staleKeys = keys.filter(key => key.startsWith('tidyscore-') && key !== CACHE)
    await Promise.all(staleKeys.map(key => caches.delete(key)))
    await self.clients.claim()

    // A previous release cached index.html before its hashed JS bundle. Once
    // that bundle disappeared, the stale page rendered blank. Refresh any
    // affected open clients once after replacing that cache.
    if (staleKeys.length > 0) {
      const windows = await self.clients.matchAll({ type: 'window' })
      await Promise.all(windows.map(client => client.navigate(client.url)))
    }
  })())
})

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET' || new URL(event.request.url).origin !== location.origin) return

  if (event.request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const response = await fetch(event.request)
        if (response.ok) {
          const cache = await caches.open(CACHE)
          await cache.put('./index.html', response.clone())
        }
        return response
      } catch {
        return (await caches.match('./index.html')) || Response.error()
      }
    })())
    return
  }

  event.respondWith(
    caches.match(event.request).then(cached => cached || fetch(event.request).then(response => {
      const isHtmlFallback = ['script', 'style'].includes(event.request.destination)
        && response.headers.get('content-type')?.includes('text/html')
      if (response.ok && !isHtmlFallback) {
        const copy = response.clone()
        caches.open(CACHE).then(cache => cache.put(event.request, copy))
      }
      return response
    })),
  )
})
