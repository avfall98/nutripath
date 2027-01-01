"use client"

import { useEffect } from "react"

export function ServiceWorkerRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return

    const onLoad = () => {
      navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" }).catch((err) => {
        console.log("[v0] Service worker registration failed:", err)
      })
    }
    const onVisible = () => {
      if (document.visibilityState !== "visible" || !navigator.serviceWorker.controller) return
      // Installed apps can resume without a navigation that would check for updates.
      void navigator.serviceWorker.getRegistration().then((registration) => registration?.update()).catch(() => {})
    }

    if (document.readyState === "complete") onLoad()
    else window.addEventListener("load", onLoad, { once: true })
    document.addEventListener("visibilitychange", onVisible)
    return () => {
      window.removeEventListener("load", onLoad)
      document.removeEventListener("visibilitychange", onVisible)
    }
  }, [])

  return null
}
