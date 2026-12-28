import { type NextRequest, NextResponse } from "next/server"
import { searchFoods } from "@/lib/food-sources"

export const dynamic = "force-dynamic"
export const maxDuration = 30
// Woolworths (Akamai) geo/bot-blocks non-AU datacenter IPs with a 403.
// Pin this function to Vercel's Sydney region so the egress IP is Australian.
export const preferredRegion = "syd1"

export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => ({}))
    const query = String(body?.query ?? "")
      .replace(/\s+/g, " ")
      .trim()

    if (query.length < 2) {
      return NextResponse.json(
        { error: "Type at least 2 characters to search for a food." },
        { status: 400 },
      )
    }
    if (query.length > 80) {
      return NextResponse.json(
        { error: "Search is too long. Try a shorter food name." },
        { status: 400 },
      )
    }

    const results = await searchFoods(query, 8)
    return NextResponse.json({ results })
  } catch (error) {
    console.log("[v0] Food search error:", error)
    return NextResponse.json({ error: "Food search failed. Please try again." }, { status: 500 })
  }
}
