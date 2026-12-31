import { type NextRequest, NextResponse } from "next/server"
import { getEntriesByDate } from "@/app/actions/entries"
import { getCurrentUserId } from "@/lib/session"
import { dateKeySchema } from "@/lib/validation"

const NO_STORE = { "Cache-Control": "private, no-store" }

export async function GET(request: NextRequest) {
  const userId = await getCurrentUserId()
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE })
  }

  const parsed = dateKeySchema.safeParse(request.nextUrl.searchParams.get("date"))
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid date" }, { status: 400, headers: NO_STORE })
  }

  try {
    const rows = await getEntriesByDate(parsed.data)
    return NextResponse.json(rows, { headers: NO_STORE })
  } catch (error) {
    console.log("[v0] GET /api/entries error:", error)
    return NextResponse.json({ error: "Failed to load entries" }, { status: 500, headers: NO_STORE })
  }
}
