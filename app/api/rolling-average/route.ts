import { type NextRequest, NextResponse } from "next/server"
import { z } from "zod"
import { loadRollingAverage } from "@/lib/rolling-average"
import { getCurrentUserId } from "@/lib/session"

const NO_STORE = { "Cache-Control": "private, no-store" }

const daysSchema = z.coerce.number().int().min(1).max(28)

export async function GET(request: NextRequest) {
  const userId = await getCurrentUserId()
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE })
  }

  const rawDays = request.nextUrl.searchParams.get("days")
  const parsed = daysSchema.safeParse(rawDays ?? 7)
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid number of days" }, { status: 400, headers: NO_STORE })
  }

  try {
    const rolling = await loadRollingAverage(parsed.data)
    return NextResponse.json(rolling, { headers: NO_STORE })
  } catch (error) {
    console.log("[v0] GET /api/rolling-average error:", error)
    return NextResponse.json({ error: "Failed to load rolling average" }, { status: 500, headers: NO_STORE })
  }
}
