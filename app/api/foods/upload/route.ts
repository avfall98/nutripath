import { put } from "@vercel/blob"
import { type NextRequest, NextResponse } from "next/server"
import { getCurrentUserId } from "@/lib/session"

const MAX_SIZE = 10 * 1024 * 1024 // 10MB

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
