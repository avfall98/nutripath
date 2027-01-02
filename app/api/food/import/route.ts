import { type NextRequest, NextResponse } from "next/server"
import {
  cleanColesProductUrl,
  extractStockcode,
  fetchColesProduct,
  fetchWoolworthsProduct,
  isColesUrl,
  isWoolworthsUrl,
  parseColesProduct,
  parseWoolworthsProduct,
} from "@/lib/food-sources"
import { getCurrentUserId } from "@/lib/session"
import { rateLimit } from "@/lib/rate-limit"

export const dynamic = "force-dynamic"
export const maxDuration = 30
// Woolworths (Akamai) geo/bot-blocks non-AU datacenter IPs with a 403.
// Pin this function to Vercel's Sydney region so the egress IP is Australian.
export const preferredRegion = "syd1"

async function importFromColes(query: string) {
  const cleanedUrl = cleanColesProductUrl(query)
  if (!cleanedUrl) {
    return NextResponse.json(
      { error: "That Coles link is not a product page. Paste a link like https://www.coles.com.au/product/..." },
      { status: 400 },
    )
  }

  const fetched = await fetchColesProduct(cleanedUrl)
  if (!fetched.ok) {
    if (fetched.status === 0) {
      return NextResponse.json(
        { error: "Coles import is not available right now. Enter the details manually." },
        { status: 503 },
      )
    }
    if (fetched.status === 422) {
      return NextResponse.json(
        { error: "Coles returned a page we could not read. Check the product link and try again." },
        { status: 502 },
      )
    }
    return NextResponse.json(
      { error: `Coles returned ${fetched.status}. Please try again in a moment.` },
      { status: 502 },
    )
  }

  const product = parseColesProduct(fetched.product, cleanedUrl)
  if (!product) {
    return NextResponse.json({ error: "Product found but it has no name." }, { status: 422 })
  }
  return NextResponse.json({ product })
}

async function importFromWoolworths(query: string) {
  const stockcode = extractStockcode(query)
  if (!stockcode) {
    return NextResponse.json(
      {
        error: "Could not find a stockcode. Paste a Woolworths product URL or enter a stockcode.",
      },
      { status: 400 },
    )
  }

  const fetched = await fetchWoolworthsProduct(stockcode)
  if (!fetched.ok) {
    if (fetched.status === 403) {
      const hasProxy = Boolean(process.env.WOOLWORTHS_PROXY_URL)
      return NextResponse.json(
        {
          error: hasProxy
            ? "Woolworths still blocked the request (403) even through the configured proxy. The proxy may not be routing through an Australian residential IP. Check WOOLWORTHS_PROXY_URL, or enter the details manually."
            : "Woolworths blocked the request (403). Their bot protection rejected the server's IP. Set a WOOLWORTHS_PROXY_URL (an AU residential proxy) to route around it, or enter the details manually.",
        },
        { status: 502 },
      )
    }
    if (fetched.status === 404) {
      return NextResponse.json({ error: "No product data found for that stockcode." }, { status: 404 })
    }
    return NextResponse.json(
      { error: `Woolworths returned ${fetched.status}. Please try again in a moment.` },
      { status: 502 },
    )
  }

  const product = parseWoolworthsProduct(fetched.product, stockcode)
  if (!product) {
    return NextResponse.json({ error: "Product found but it has no name." }, { status: 422 })
  }
  return NextResponse.json({ product })
}

export async function POST(request: NextRequest) {
  const userId = await getCurrentUserId()
  if (!userId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  const limit = rateLimit(`food-import:${userId}`, 20, 60_000)
  if (!limit.ok) {
    return NextResponse.json(
      { error: "Too many import requests. Please wait a moment and try again." },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSeconds) } },
    )
  }

  try {
    const body = await request.json().catch(() => ({}))
    const query = String(body?.query ?? "").trim()
    if (!query) {
      return NextResponse.json(
        { error: "Paste a Woolworths or Coles product link." },
        { status: 400 },
      )
    }

    if (isColesUrl(query)) return await importFromColes(query)
    if (isWoolworthsUrl(query) || /^\d+$/.test(query)) return await importFromWoolworths(query)
    return NextResponse.json(
      { error: "Only Woolworths and Coles product links are supported. Paste one of those, or enter the details manually." },
      { status: 400 },
    )
  } catch (error) {
    console.log("[v0] Food import error:", error)
    return NextResponse.json(
      { error: "Failed to fetch product. Please check the URL and try again." },
      { status: 500 },
    )
  }
}
