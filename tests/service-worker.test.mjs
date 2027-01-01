import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { test } from "node:test"
import vm from "node:vm"

const source = readFileSync(new URL("../public/sw.js", import.meta.url), "utf8")

function loadWorker({ origin = "https://nutritrack.example", fetch } = {}) {
  const handlers = new Map()
  const calls = []
  const cacheNames = new Set(["nutritrack-v1", "nutritrack-v2", "unrelated-cache"])
  vm.runInNewContext(source, {
    self: {
      location: new URL(origin),
      addEventListener: (event, handler) => handlers.set(event, handler),
      skipWaiting: async () => { calls.push("skipWaiting") },
      clients: { claim: async () => { calls.push("claim") } },
      registration: { unregister: async () => { calls.push("unregister") } },
    },
    caches: {
      keys: async () => [...cacheNames],
      delete: async (key) => cacheNames.delete(key),
    },
    fetch,
    Response,
    URL,
  })

  return {
    calls,
    cacheNames,
    lifecycle: (name) => new Promise((resolve) => handlers.get(name)({ waitUntil: resolve })),
    intercept(path, options = {}) {
      let response
      handlers.get("fetch")?.({
        request: { url: new URL(path, origin).href, method: "GET", mode: "cors", ...options },
        respondWith: (result) => { response = result },
      })
      return response
    },
  }
}

test("upgrades installed clients and removes only legacy NutriTrack caches", async () => {
  const worker = loadWorker()
  await worker.lifecycle("install")
  await worker.lifecycle("activate")
  assert.deepEqual(worker.calls, ["skipWaiting", "claim"])
  assert.deepEqual([...worker.cacheNames], ["unrelated-cache"])
})

test("a saved meal is followed by a network read, not a cached API response", async () => {
  const path = "/api/entries?date=2026-12-31"
  const worker = loadWorker()
  let entries = []
  async function request(path, options) {
    const intercepted = worker.intercept(path, options)
    if (intercepted) return intercepted
    if (options?.method === "POST") entries = [{ id: 1, name: "Breakfast" }]
    return Response.json(entries)
  }

  assert.deepEqual(await (await request(path)).json(), [])
  await request("/", { method: "POST" })
  assert.deepEqual(await (await request(path)).json(), [{ id: 1, name: "Breakfast" }])
})

test("leaves RSC, assets, API navigations and other origins to the browser", () => {
  const worker = loadWorker()
  assert.equal(worker.intercept("/api/rolling-average?days=7"), undefined)
  assert.equal(worker.intercept("/api/entries", { mode: "navigate" }), undefined)
  assert.equal(worker.intercept("/?_rsc=example", { headers: new Headers({ RSC: "1" }) }), undefined)
  assert.equal(worker.intercept("/_next/static/chunks/app.js"), undefined)
  assert.equal(worker.intercept("https://another.example/", { mode: "navigate" }), undefined)
})

test("returns live documents and a non-personal offline notice on network failure", async () => {
  const livePage = new Response("Current dashboard", { headers: { "Cache-Control": "private, no-store" } })
  const online = loadWorker({ fetch: async () => livePage })
  assert.equal(await online.intercept("/", { mode: "navigate" }), livePage)

  const offline = loadWorker({ fetch: async () => { throw new TypeError("Offline") } })
  const response = await offline.intercept("/?d=31122026", { mode: "navigate" })
  assert.equal(response.status, 503)
  assert.equal(response.headers.get("Cache-Control"), "no-store")
  assert.match(await response.text(), /You’re offline/)
})

test("dev preview cleans old caches and unregisters without intercepting requests", async () => {
  const worker = loadWorker({ origin: "http://localhost:3000" })
  await worker.lifecycle("activate")
  assert.deepEqual(worker.calls, ["unregister"])
  assert.deepEqual([...worker.cacheNames], ["unrelated-cache"])
  assert.equal(worker.intercept("/", { mode: "navigate" }), undefined)
})
