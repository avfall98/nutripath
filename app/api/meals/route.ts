import { NextResponse } from "next/server"
import { getMeals } from "@/app/actions/meals"
import { getCurrentUserId } from "@/lib/session"

const NO_STORE = { "Cache-Control": "private, no-store" }

export async function GET() {
  const userId = await getCurrentUserId()
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE })
  }

  try {
    const meals = await getMeals()
    return NextResponse.json(meals, { headers: NO_STORE })
  } catch (error) {
    console.log("[v0] GET /api/meals error:", error)
    return NextResponse.json({ error: "Failed to load meals" }, { status: 500, headers: NO_STORE })
  }
}
