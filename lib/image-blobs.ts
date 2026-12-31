import "server-only"
import { del, list } from "@vercel/blob"
import { and, eq, like } from "drizzle-orm"
import { db } from "@/lib/db"
import { foods, meals } from "@/lib/db/schema"

const IMAGE_ROUTE = "/api/foods/image"
const USER_PREFIX = "foods"

export const MAX_IMAGES_PER_USER = 100
export const MAX_IMAGE_BYTES_PER_USER = 200 * 1024 * 1024

function userPrefix(userId: string): string {
  return `${USER_PREFIX}/${userId}/`
}

// Uploaded images are stored privately under foods/<userId>/<uuid>.<ext> and
// served through /api/foods/image?pathname=... . This maps such a URL back to
// its blob pathname, returning null for external URLs or another user's blob.
export function ownedBlobPathname(userId: string, imageUrl: string | null | undefined): string | null {
  if (!imageUrl) return null
  let url: URL
  try {
    url = new URL(imageUrl, "https://internal.invalid")
  } catch {
    return null
  }
  if (url.pathname !== IMAGE_ROUTE) return null
  const pathname = url.searchParams.get("pathname")
  if (!pathname) return null
  if (pathname.includes("..") || pathname.includes("\\")) return null
  return pathname.startsWith(userPrefix(userId)) ? pathname : null
}

export async function getUserImageUsage(userId: string): Promise<{ count: number; bytes: number }> {
  let count = 0
  let bytes = 0
  let cursor: string | undefined
  do {
    const result = await list({ prefix: userPrefix(userId), limit: 1000, cursor })
    for (const blob of result.blobs) {
      count += 1
      bytes += blob.size
    }
    cursor = result.hasMore ? result.cursor : undefined
  } while (cursor)
  return { count, bytes }
}

// Meals can be duplicated (copying their image URL), so a blob stays alive as
// long as any food or meal row still points at it.
async function isImageStillReferenced(userId: string, pathname: string): Promise<boolean> {
  const uploadedUrlPattern = `${IMAGE_ROUTE}?%`
  const [foodRows, mealRows] = await Promise.all([
    db
      .select({ imageUrl: foods.imageUrl })
      .from(foods)
      .where(and(eq(foods.userId, userId), like(foods.imageUrl, uploadedUrlPattern))),
    db
      .select({ imageUrl: meals.imageUrl })
      .from(meals)
      .where(and(eq(meals.userId, userId), like(meals.imageUrl, uploadedUrlPattern))),
  ])
  return [...foodRows, ...mealRows].some((row) => ownedBlobPathname(userId, row.imageUrl) === pathname)
}

// Deletes an uploaded blob once nothing references it. Failures are logged and
// swallowed so storage cleanup never breaks the save or delete that triggered it.
export async function deleteImageIfUnused(userId: string, imageUrl: string | null | undefined): Promise<void> {
  const pathname = ownedBlobPathname(userId, imageUrl)
  if (!pathname) return
  try {
    if (await isImageStillReferenced(userId, pathname)) return
    await del(pathname)
  } catch (error) {
    console.log("[v0] Image blob cleanup failed:", error)
  }
}
