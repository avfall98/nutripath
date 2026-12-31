import { put } from "@vercel/blob"
import { type NextRequest, NextResponse } from "next/server"
import { getCurrentUserId } from "@/lib/session"
import { getUserImageUsage, MAX_IMAGE_BYTES_PER_USER, MAX_IMAGES_PER_USER } from "@/lib/image-blobs"
import { rateLimit } from "@/lib/rate-limit"

const MAX_SIZE = 10 * 1024 * 1024 // 10MB
const UPLOADS_PER_MINUTE = 20

// Only raster formats. SVG is deliberately excluded: it can carry script and
// would execute on our origin when served back by /api/foods/image.
const ALLOWED_TYPES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/avif": "avif",
  "image/gif": "gif",
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const userId = await getCurrentUserId()
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  const limit = rateLimit(`image-upload:${userId}`, UPLOADS_PER_MINUTE, 60_000)
  if (!limit.ok) {
    return NextResponse.json(
      { error: "Too many uploads. Please wait a moment and try again." },
      {
        status: 429,
        headers: { "Retry-After": String(limit.retryAfterSeconds) },
      },
    )
  }

  try {
    const formData = await request.formData()
    const file = formData.get("file")

    if (!(file instanceof File)) {
      return NextResponse.json({ error: "No file provided" }, { status: 400 })
    }
    const ext = ALLOWED_TYPES[file.type]
    if (!ext) {
      return NextResponse.json({ error: "Unsupported image type" }, { status: 415 })
    }
    if (file.size === 0) {
      return NextResponse.json({ error: "File is empty" }, { status: 400 })
    }
    if (file.size > MAX_SIZE) {
      return NextResponse.json({ error: "Image is too large (max 10MB)" }, { status: 400 })
    }

    // Cap what one account can store so uploads can't grow without bound.
    const usage = await getUserImageUsage(userId)
    if (usage.count >= MAX_IMAGES_PER_USER || usage.bytes + file.size > MAX_IMAGE_BYTES_PER_USER) {
      return NextResponse.json(
        { error: "Image storage is full. Delete or replace some photos to free up space." },
        { status: 413 },
      )
    }

    // The Blob store is private, so upload with private access and serve the
    // file through our own /api/foods/image route (private URLs aren't public).
    // Keys are namespaced per user so the serving route can enforce ownership.
    const blob = await put(`foods/${userId}/${crypto.randomUUID()}.${ext}`, file, {
      access: "private",
      addRandomSuffix: false,
      contentType: file.type,
    })

    const url = `/api/foods/image?pathname=${encodeURIComponent(blob.pathname)}`
    return NextResponse.json({ url })
  } catch (error) {
    console.log("[v0] Food image upload route error:", error)
    return NextResponse.json({ error: "Upload failed" }, { status: 500 })
  }
}
