import { NextResponse } from "next/server"
import { getFoodById } from "@/app/actions/foods"
import { getCurrentUserId } from "@/lib/session"
import { idSchema } from "@/lib/validation"

const NO_STORE = { "Cache-Control": "private, no-store" }

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const userId = await getCurrentUserId()
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE })
  }

  const parsed = idSchema.safeParse(Number((await params).id))
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid food id" }, { status: 400, headers: NO_STORE })
  }

  try {
    const food = await getFoodById(parsed.data)
    if (!food) {
      return NextResponse.json({ error: "Food not found" }, { status: 404, headers: NO_STORE })
    }
    return NextResponse.json(food, { headers: NO_STORE })
  } catch (error) {
    console.log("[v0] GET /api/foods/[id] error:", error)
    return NextResponse.json({ error: "Failed to load food" }, { status: 500, headers: NO_STORE })
  }
}
