"use client"

import { useEffect } from "react"

export function ServiceWorkerRegister() {
  useEffect(() => {
    // The service worker caches same-origin requests (including Next's dev
    // chunks). Registering it in development makes the v0 preview load stale
    // or half-compiled assets, so only register it on production deployments.
    if (process.env.NODE_ENV !== "production") return
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) return
    const onLoad = () => {
      navigator.serviceWorker.register("/sw.js").catch((err) => {
        console.log("[v0] Service worker registration failed:", err)
      })
    }
    if (document.readyState === "complete") {
      onLoad()
    } else {
      window.addEventListener("load", onLoad)
      return () => window.removeEventListener("load", onLoad)
    }
  }, [])

  return null
}
