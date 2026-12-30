import { type NextRequest, NextResponse } from "next/server"
import { lookupOpenFoodFacts, lookupWoolworthsByBarcode } from "@/lib/food-sources"
import type { LookupSource, ProductDetails } from "@/lib/food-types"
import { getCurrentUserId } from "@/lib/session"
import { rateLimit } from "@/lib/rate-limit"

export const dynamic = "force-dynamic"
export const maxDuration = 30
// Woolworths (Akamai) geo/bot-blocks non-AU datacenter IPs with a 403.
// Pin this function to Vercel's Sydney region so the egress IP is Australian.
export const preferredRegion = "syd1"

export async function POST(request: NextRequest) {
  const userId = await getCurrentUserId()
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  const limit = rateLimit(`barcode:${userId}`, 20, 60_000)
  if (!limit.ok) {
    return NextResponse.json(
      { error: "Too many barcode lookups. Please wait a moment and try again." },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSeconds) } },
    )
  }

  try {
    const body = await request.json().catch(() => ({}))
    const barcode = String(body?.barcode ?? "").trim()
    const requestedSource = body?.source as LookupSource | undefined

    if (!barcode || !/^\d{6,14}$/.test(barcode)) {
      return NextResponse.json({ error: "A valid product barcode is required." }, { status: 400 })
    }

    let product: ProductDetails | null = null

    // A. Primary lookup: Woolworths (skipped when the caller pins OFF).
    if (requestedSource !== "openfoodfacts") {
      product = await lookupWoolworthsByBarcode(barcode)
    }

    // B. Secondary fallback: Open Food Facts.
    if (!product && requestedSource !== "woolworths") {
      product = await lookupOpenFoodFacts(barcode)
    }

    // C. Not found in either source.
    if (!product) {
      return NextResponse.json(
        { error: "Product barcode not found. Try entering URL or manual entry." },
        { status: 404 },
      )
    }

    return NextResponse.json({ product })
  } catch (error) {
    console.log("[v0] Barcode lookup error:", error)
    return NextResponse.json(
      { error: "Barcode lookup failed. Try entering URL or manual entry." },
      { status: 500 },
    )
  }
}
