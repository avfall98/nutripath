/* NutriTrack service worker — offline notice only; no private data on disk. */
const host = self.location.hostname
const IS_DEV_PREVIEW =
  host === "localhost" ||
  host === "127.0.0.1" ||
  host.endsWith(".local") ||
  host.endsWith(".v0.build") ||
  host.endsWith(".v0.dev") ||
  host.endsWith(".v0.app")

self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting())
})

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    // Older versions saved authenticated HTML and API responses, even with no-store.
    const keys = await caches.keys()
    await Promise.all(keys.filter((key) => key.startsWith("nutritrack-")).map((key) => caches.delete(key)))
    if (IS_DEV_PREVIEW) {
      await self.registration.unregister()
    } else {
      await self.clients.claim()
    }
  })())
})

if (!IS_DEV_PREVIEW) {
  self.addEventListener("fetch", (event) => {
    const { request } = event
    // Leave JSON, Next.js RSC requests, server actions and assets to the browser.
    if (request.method !== "GET" || request.mode !== "navigate") return
    const url = new URL(request.url)
    if (url.origin !== self.location.origin || url.pathname === "/api" || url.pathname.startsWith("/api/")) return

    event.respondWith(fetch(request).catch(() => new Response(`<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Offline · NutriTrack</title>
<main>
  <h1>You’re offline</h1>
  <p>Reconnect to see your latest meals and log food.</p>
  <a href="/">Try again</a>
</main>
</html>`, {
      status: 503,
      headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
    })))
  })
}
