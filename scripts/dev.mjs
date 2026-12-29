import { spawn } from "node:child_process"
import { createRequire } from "node:module"
import net from "node:net"

const require = createRequire(import.meta.url)
const nextBin = require.resolve("next/dist/bin/next")
const port = Number(process.env.PORT) || 3000
const origin = `http://127.0.0.1:${port}`

// Routes warmed right after the dev server binds its port so the v0 preview's
// first request doesn't pay for Next's on-demand compilation.
const ROUTES = ["/", "/signin", "/meals", "/meals/new", "/foods", "/stats", "/profile"]
const ASSET_CONCURRENCY = 6

const devServer = spawn(process.execPath, [nextBin, "dev", "--port", String(port)], {
  stdio: "inherit",
})

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => devServer.kill(signal))
}
devServer.on("exit", (code) => process.exit(code ?? 0))

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

function isListening() {
  return new Promise((resolve) => {
    const socket = net.connect({ port, host: "127.0.0.1" })
    socket.once("connect", () => {
      socket.end()
      resolve(true)
    })
    socket.once("error", () => resolve(false))
  })
}

async function waitForServer(maxAttempts = 480) {
  for (let i = 0; i < maxAttempts; i++) {
    if (await isListening()) return true
    await sleep(250)
  }
  return false
}

async function fetchAndDrain(url, headers) {
  try {
    const res = await fetch(url, { headers, redirect: "manual" })
    return { status: res.status, body: await res.text() }
  } catch {
    return null
  }
}

// Fetch the route's HTML then every /_next asset it references so both the
// server render and the client chunks are compiled before the browser asks.
async function warmRoute(path) {
  const started = Date.now()
  const page = await fetchAndDrain(origin + path, { accept: "text/html" })
  if (!page) return

  const assets = new Set()
  for (const match of page.body.matchAll(/(?:src|href)="(\/_next\/[^"]+\.(?:js|css))"/g)) {
    assets.add(match[1])
  }

  const queue = [...assets]
  await Promise.all(
    Array.from({ length: Math.min(ASSET_CONCURRENCY, queue.length) }, async () => {
      while (queue.length) {
        await fetchAndDrain(origin + queue.shift(), { accept: "*/*" })
      }
    }),
  )

  console.log(
    `[dev] warmed ${path} (${page.status}, ${assets.size} assets) in ${Date.now() - started}ms`,
  )
}

async function warmAll() {
  try {
    if (!(await waitForServer())) return
    for (const route of ROUTES) {
      if (devServer.exitCode !== null) return
      await warmRoute(route)
    }
  } catch (error) {
    console.log("[dev] route warmup skipped:", error?.message ?? error)
  }
}

warmAll()
