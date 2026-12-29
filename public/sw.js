/* NutriTrack service worker — minimal, network-first with offline fallback. */
const CACHE_NAME = "nutritrack-v2"
const APP_SHELL = ["/", "/manifest.json", "/icons/icon-192x192.png", "/icons/icon-512x512.png"]

// Localhost and v0 sandbox previews serve from a dev server whose chunk URLs
// stay the same while their contents change, so a cache-first worker there
// hands the browser stale code. On those origins the worker removes itself
// (and any older cache) instead of caching anything.
const host = self.location.hostname
const IS_DEV_PREVIEW =
  host === "localhost" ||
  host === "127.0.0.1" ||
  host.endsWith(".local") ||
  host.endsWith(".v0.build") ||
  host.endsWith(".v0.dev") ||
  host.endsWith(".v0.app")

if (IS_DEV_PREVIEW) {
  self.addEventListener("install", () => {
    self.skipWaiting()
  })

  self.addEventListener("activate", (event) => {
    event.waitUntil(
      Promise.all([
        caches.keys().then((keys) => Promise.all(keys.map((key) => caches.delete(key)))),
        self.registration.unregister(),
      ]).then(() => self.clients.claim()),
    )
  })
} else {
  self.addEventListener("install", (event) => {
    event.waitUntil(
      caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)).catch(() => {}),
    )
    self.skipWaiting()
  })

  self.addEventListener("activate", (event) => {
    event.waitUntil(
      caches
        .keys()
        .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))),
    )
    self.clients.claim()
  })

  self.addEventListener("fetch", (event) => {
    const { request } = event
    // Only handle GET requests; let the browser deal with everything else (POST actions, etc.)
    if (request.method !== "GET") return

    // Network-first for navigations so users always get fresh content when online.
    if (request.mode === "navigate") {
      event.respondWith(
        fetch(request)
          .then((response) => {
            const copy = response.clone()
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy)).catch(() => {})
            return response
          })
          .catch(() => caches.match(request).then((cached) => cached || caches.match("/"))),
      )
      return
    }

    // Cache-first for static same-origin assets.
    const url = new URL(request.url)
    if (url.origin === self.location.origin) {
      event.respondWith(
        caches.match(request).then((cached) => {
          if (cached) return cached
          return fetch(request).then((response) => {
            if (response.ok && response.type === "basic") {
              const copy = response.clone()
              caches.open(CACHE_NAME).then((cache) => cache.put(request, copy)).catch(() => {})
            }
            return response
          })
        }),
      )
    }
  })
}
