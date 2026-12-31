import { type NextRequest, NextResponse } from "next/server"
import { getFavouriteFoods } from "@/app/actions/foods"
import { getCurrentUserId } from "@/lib/session"
import { limitSchema } from "@/lib/validation"

const NO_STORE = { "Cache-Control": "private, no-store" }

export async function GET(request: NextRequest) {
  const userId = await getCurrentUserId()
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE })
  }

  const rawLimit = request.nextUrl.searchParams.get("limit")
  const parsed = limitSchema.safeParse(rawLimit == null ? 20 : Number(rawLimit))
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid limit" }, { status: 400, headers: NO_STORE })
  }

  try {
    const foods = await getFavouriteFoods(parsed.data)
    return NextResponse.json(foods, { headers: NO_STORE })
  } catch (error) {
    console.log("[v0] GET /api/foods/favourites error:", error)
    return NextResponse.json({ error: "Failed to load favourite foods" }, { status: 500, headers: NO_STORE })
  }
}
