import { get } from "@vercel/blob"
import { type NextRequest, NextResponse } from "next/server"
import { getCurrentUserId } from "@/lib/session"

const ALLOWED_CONTENT_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/avif",
  "image/gif",
])

const UNAUTHORIZED_HEADERS = {
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
}

export async function GET(request: NextRequest) {
  const userId = await getCurrentUserId()
  if (!userId) {
    return new NextResponse("Unauthorized", { status: 401, headers: UNAUTHORIZED_HEADERS })
  }

  try {
    const pathname = request.nextUrl.searchParams.get("pathname") ?? ""
    if (!pathname) {
      return NextResponse.json({ error: "Missing pathname" }, { status: 400 })
    }

    // Only serve blobs under the signed-in user's own namespace, and reject
    // path traversal attempts.
    if (pathname.includes("..") || pathname.includes("\\")) {
      return new NextResponse("Not found", { status: 404, headers: UNAUTHORIZED_HEADERS })
    }
    if (!pathname.startsWith(`foods/${userId}/`)) {
      return new NextResponse("Not found", { status: 404, headers: UNAUTHORIZED_HEADERS })
    }

    const result = await get(pathname, {
      access: "private",
      ifNoneMatch: request.headers.get("if-none-match") ?? undefined,
    })

    if (!result) {
      return new NextResponse("Not found", { status: 404, headers: UNAUTHORIZED_HEADERS })
    }

    const contentType = result.blob.contentType
    if (!contentType || !ALLOWED_CONTENT_TYPES.has(contentType)) {
      return new NextResponse("Not found", { status: 404, headers: UNAUTHORIZED_HEADERS })
    }

    const headers = {
      "Content-Type": contentType,
      ETag: result.blob.etag,
      "Cache-Control": "private, max-age=3600",
      "X-Content-Type-Options": "nosniff",
      "Content-Disposition": "inline",
    }

    if (result.statusCode === 304) {
      return new NextResponse(null, { status: 304, headers })
    }

    return new NextResponse(result.stream, { headers })
  } catch (error) {
    console.log("[v0] Food image serve error:", error)
    return NextResponse.json({ error: "Failed to serve image" }, { status: 500 })
  }
}
