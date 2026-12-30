import "server-only"
import { cache } from "react"
import { auth } from "@/auth"
import { PREVIEW_USER_ID, isPreviewBypassEnabled } from "@/lib/preview-auth"

const getSession = cache(() => auth())

/**
 * Returns the current signed-in user's id, read from the server-side session
 * only, or null when there is no session. Never accepts a userId from client
 * input.
 */
export async function getCurrentUserId(): Promise<string | null> {
  const session = await getSession()
  const userId = session?.user?.id
  if (userId) return userId
  // No session: fall back to the fixed test user in non-production previews so
  // their data renders as demo data. Never active in production.
  if (isPreviewBypassEnabled()) return PREVIEW_USER_ID as string
  return null
}

/**
 * Like getCurrentUserId, but throws when unauthenticated. Use from server
 * actions; route handlers should call getCurrentUserId and return a 401.
 */
export async function requireUserId(): Promise<string> {
  const userId = await getCurrentUserId()
  if (!userId) throw new Error("Unauthorized")
  return userId
}
