/**
 * Preview sign-in bypass.
 *
 * Lets the app be viewed without a real Google sign-in in LOCAL DEVELOPMENT
 * only (the v0 dev preview and `next dev`). When enabled, the app behaves as
 * if a fixed test user is signed in, so their food data is used as demo data.
 *
 * Vercel preview deployments are publicly reachable, so they must sign in like
 * production: the bypass requires `NODE_ENV === "development"` and rejects any
 * Vercel environment other than `development`. It also requires
 * `PREVIEW_USER_ID` to be set.
 * Keep this module edge-safe (env reads only) so it can run inside the
 * middleware runtime via auth.config.ts.
 */
export const PREVIEW_USER_ID = process.env.PREVIEW_USER_ID

export function isPreviewBypassEnabled(): boolean {
  if (!PREVIEW_USER_ID) return false
  if (process.env.NODE_ENV !== "development") return false
  const vercelEnv = process.env.VERCEL_ENV
  if (vercelEnv && vercelEnv !== "development") return false
  return true
}
