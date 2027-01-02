import { unstable_isUnrecognizedActionError } from "next/navigation"

/**
 * Server actions are addressed by an ID derived from the action's file, export
 * name and the server build's encryption key. A page left open across a new
 * deployment (or a dev server restart) keeps posting the old ID, and the
 * server rejects it as an unrecognized action.
 */
export function isStaleServerActionError(error: unknown): boolean {
  if (unstable_isUnrecognizedActionError(error)) return true
  if (error instanceof Error) {
    if (error.name === "UnrecognizedActionError") return true
    // Fallback in case the error class comes from a duplicated client bundle.
    return /^Server Action ".*" was not found on the server/.test(error.message)
  }
  return false
}

const RELOAD_GUARD_KEY = "nutritrack:stale-action-reload-at"
const RELOAD_GUARD_MS = 10_000

/**
 * Reloads the page so the browser picks up client code matching the server
 * that is actually running. Returns false when a reload already happened
 * moments ago, so a persistent mismatch can't trap the page in a reload loop.
 */
export function reloadForStaleAction(): boolean {
  if (typeof window === "undefined") return false
  try {
    const last = Number(window.sessionStorage.getItem(RELOAD_GUARD_KEY) ?? 0)
    if (Date.now() - last < RELOAD_GUARD_MS) return false
    window.sessionStorage.setItem(RELOAD_GUARD_KEY, String(Date.now()))
  } catch {
    // sessionStorage can be unavailable (locked-down browsers) — reload anyway.
  }
  window.location.reload()
  return true
}
