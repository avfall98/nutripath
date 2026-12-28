import "server-only"
import type { FoodSearchResult, ProductDetails } from "@/lib/food-types"

const KJ_PER_KCAL = 4.184
const OFF_UA = "NutriPath/1.0 (nutrition tracker)"
const WHO_BROWSER_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36"

const BASE_HEADERS: Record<string, string> = {
  "User-Agent": WHO_BROWSER_UA,
  "Accept-Language": "en-AU,en;q=0.9",
  "sec-ch-ua": '"Chromium";v="124", "Google Chrome";v="124", "Not-A.Brand";v="99"',
  "sec-ch-ua-mobile": "?0",
  "sec-ch-ua-platform": '"macOS"',
}

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------

function parseNumber(value: unknown): number | null {
  if (value == null) return null
  if (typeof value === "number") return Number.isFinite(value) ? value : null
  const str = String(value).replace(/,/g, "")
  const match = str.match(/-?\d+(\.\d+)?/)
  if (!match) return null
  const n = Number(match[0])
  return Number.isFinite(n) ? n : null
}

function round(n: number, digits = 1): number {
  const f = Math.pow(10, digits)
  return Math.round(n * f) / f
}

// Per-request ceilings. A configured proxy that is unreachable hangs rather
// than failing fast, so every provider call is bounded and whole-provider
// budgets below make sure one slow source can't hold up the response.
const PRIME_TIMEOUT_MS = 3000
const WOOLWORTHS_SEARCH_TIMEOUT_MS = 5000
const WOOLWORTHS_DETAIL_TIMEOUT_MS = 10000
const WOOLWORTHS_SEARCH_BUDGET_MS = 6000
const WOOLWORTHS_BARCODE_BUDGET_MS = 12000
const OFF_PRODUCT_TIMEOUT_MS = 12000
const OFF_SEARCH_TIMEOUT_MS = 10000
const OFF_SEARCH_BUDGET_MS = 11000

async function fetchWithTimeout(url: string, init: RequestInit, ms: number): Promise<Response> {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), ms)
  try {
    return await fetch(url, { ...init, signal: controller.signal })
  } finally {
    clearTimeout(timeout)
  }
}

/** Resolve with the fallback if `promise` doesn't settle within `ms`. */
function withDeadline<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise((resolve) => {
    let settled = false
    const timer = setTimeout(() => {
      if (settled) return
      settled = true
      resolve(fallback)
    }, ms)
    promise.then(
      (value) => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        resolve(value)
      },
      () => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        resolve(fallback)
      },
    )
  })
}

/**
 * Parse a pack size string ("1kg", "1.5L", "6 x 100g") into the numeric base
 * unit that matches the serving unit (g for solids, ml for liquids).
 */
function parsePackSize(raw: string, servingUnit: "g" | "ml"): number | null {
  const text = raw.trim().toLowerCase()
  if (!text) return null

  const toBase = (value: number, unit: string | undefined) => {
    if (unit === "kg") return value * 1000
    if (servingUnit === "ml" && (unit === "l" || unit?.startsWith("litre"))) return value * 1000
    return value
  }

  const multi = text.match(/(\d+(?:\.\d+)?)\s*x\s*(\d+(?:\.\d+)?)\s*(kg|g|ml|l|litres?)?/)
  if (multi) {
    const total = Number(multi[1]) * toBase(Number(multi[2]), multi[3])
    if (Number.isFinite(total) && total > 0) return round(total, 1)
  }

  const single = text.match(/(\d+(?:[.,]\d+)?)\s*(kg|g|ml|l|litres?)?/)
  if (!single) return null
  const value = Number(single[1].replace(",", "."))
  if (!Number.isFinite(value) || value <= 0) return null
  return round(toBase(value, single[2]), 1)
}

function perServing(per100: number | null, servingNum: number | null): number | null {
  if (per100 == null || servingNum == null || servingNum <= 0) return null
  return round(per100 * (servingNum / 100), 1)
}

/** Derive the numeric serving size from the ratio of per-serve to per-100 energy. */
function deriveServingSize(perServe: number | null, per100: number | null): number | null {
  if (perServe == null || per100 == null || per100 === 0) return null
  const size = (perServe / per100) * 100
  if (!Number.isFinite(size) || size <= 0) return null
  return round(size, 0)
}

// ---------------------------------------------------------------------------
// Woolworths
// ---------------------------------------------------------------------------

/**
 * Route an outbound URL through an optional proxy when WOOLWORTHS_PROXY_URL is
 * configured, so Woolworths' Akamai bot protection sees a trusted (ideally AU
 * residential) IP instead of Vercel's datacenter IP.
 *
 * Template styles:
 *  - Contains "{url}" -> target URL (encoded) is substituted in place.
 *  - No "{url}"       -> target URL (encoded) is appended as ?url=...
 */
function proxied(targetUrl: string): string {
  const tpl = process.env.WOOLWORTHS_PROXY_URL
  if (!tpl) return targetUrl
  const encoded = encodeURIComponent(targetUrl)
  if (tpl.includes("{url}")) return tpl.replace("{url}", encoded)
  return `${tpl}${tpl.includes("?") ? "&" : "?"}url=${encoded}`
}

class CookieJar {
  private jar = new Map<string, string>()
  store(res: Response) {
    const cookies = res.headers.getSetCookie?.() ?? []
    for (const c of cookies) {
      const [kv] = c.split(";")
      const i = kv.indexOf("=")
      if (i === -1) continue
      this.jar.set(kv.slice(0, i).trim(), kv.slice(i + 1))
    }
  }
  header(): string {
    return [...this.jar.entries()].map(([k, v]) => `${k}=${v}`).join("; ")
  }
}

/** Prime Akamai bot-protection cookies via a homepage GET. */
async function createWoolworthsSession(): Promise<CookieJar> {
  const jar = new CookieJar()
  try {
    const home = await fetchWithTimeout(
      proxied("https://www.woolworths.com.au/"),
      {
        headers: {
          ...BASE_HEADERS,
          Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
          "sec-fetch-dest": "document",
          "sec-fetch-mode": "navigate",
          "sec-fetch-site": "none",
        },
        cache: "no-store",
      },
      PRIME_TIMEOUT_MS,
    )
    jar.store(home)
    await home.text().catch(() => {})
  } catch (e) {
    console.log("[v0] Woolworths cookie prime failed:", e)
  }
  return jar
}

async function woolworthsSearchRaw(term: string, pageSize: number, jar: CookieJar): Promise<any[] | null> {
  try {
    const res = await fetchWithTimeout(
      proxied("https://www.woolworths.com.au/apis/ui/Search/products"),
      {
        method: "POST",
        headers: {
          ...BASE_HEADERS,
          "Content-Type": "application/json",
          Accept: "application/json, text/plain, */*",
          Referer: "https://www.woolworths.com.au/shop/search/products",
          "x-requested-with": "OnlineShopping.WebApp",
          "sec-fetch-dest": "empty",
          "sec-fetch-mode": "cors",
          "sec-fetch-site": "same-origin",
          Cookie: jar.header(),
        },
        body: JSON.stringify({ SearchTerm: term, PageSize: pageSize }),
        cache: "no-store",
      },
      WOOLWORTHS_SEARCH_TIMEOUT_MS,
    )
    if (!res.ok) {
      console.log("[v0] Woolworths search failed:", res.status)
      return null
    }
    jar.store(res)
    const json = await res.json().catch(() => null)
    return Array.isArray(json?.Products) ? json.Products : []
  } catch (e) {
    console.log("[v0] Woolworths search error:", e)
    return null
  }
}

export type WoolworthsFetchResult =
  | { ok: true; product: any }
  | { ok: false; status: number }

/** Fetch full product detail for a stockcode within an already-primed session. */
async function fetchWoolworthsProductWithJar(
  stockcode: string,
  jar: CookieJar,
): Promise<WoolworthsFetchResult> {
  try {
    const apiUrl = `https://www.woolworths.com.au/apis/ui/product/detail/${stockcode}`
    const res = await fetchWithTimeout(
      proxied(apiUrl),
      {
        headers: {
          ...BASE_HEADERS,
          Accept: "application/json, text/plain, */*",
          Referer: `https://www.woolworths.com.au/shop/productdetails/${stockcode}`,
          "x-requested-with": "OnlineShopping.WebApp",
          "sec-fetch-dest": "empty",
          "sec-fetch-mode": "cors",
          "sec-fetch-site": "same-origin",
          Cookie: jar.header(),
        },
        cache: "no-store",
      },
      WOOLWORTHS_DETAIL_TIMEOUT_MS,
    )
    if (!res.ok) {
      console.log("[v0] Woolworths detail failed:", res.status)
      return { ok: false, status: res.status }
    }
    const json = await res.json().catch(() => null)
    const product = json?.Product ?? json?.product ?? null
    if (!product) return { ok: false, status: 404 }
    return { ok: true, product }
  } catch (e) {
    console.log("[v0] Woolworths detail error:", e)
    return { ok: false, status: 502 }
  }
}

/** Fetch full product detail for a stockcode. */
export async function fetchWoolworthsProduct(stockcode: string): Promise<WoolworthsFetchResult> {
  const jar = await createWoolworthsSession()
  return fetchWoolworthsProductWithJar(stockcode, jar)
}

type ParsedNutrition = {
  perServe: Record<string, { value: number | null; unit: string }>
  per100: Record<string, { value: number | null; unit: string }>
}

// Order matters: scanned with `.find()`, so more specific matchers must come
// first. `satfat` ("Fat Saturated") before `fat` ("Fat Total") so the saturated
// row isn't swallowed by the generic fat matcher.
const NUTRIENT_MATCHERS: { key: string; test: (name: string) => boolean }[] = [
  { key: "energy", test: (n) => n.includes("energy") && n.includes("kj") },
  { key: "protein", test: (n) => n.includes("protein") },
  { key: "satfat", test: (n) => n.includes("fatsaturated") },
  { key: "fat", test: (n) => n.includes("fattotal") },
  { key: "sugars", test: (n) => n.includes("sugars") },
  { key: "carbs", test: (n) => n.includes("carbohydrate") },
  { key: "fiber", test: (n) => n.includes("dietaryfibre") || n.includes("dietaryfiber") },
  { key: "sodium", test: (n) => n.includes("sodium") },
]

/**
 * Woolworths stores nutrition as a JSON string in
 * AdditionalAttributes.nutritionalinformation with an `Attributes` array whose
 * entries look like:
 *   { Name: "Energy kJ Quantity Per Serve - Total - NIP", Value: "1100.0kJ" }
 */
function parseNutritionalInformation(raw: unknown): ParsedNutrition {
  const result: ParsedNutrition = { perServe: {}, per100: {} }
  let data: any = raw
  if (typeof raw === "string") {
    try {
      data = JSON.parse(raw)
    } catch {
      return result
    }
  }
  const attributes: any[] = Array.isArray(data?.Attributes)
    ? data.Attributes
    : Array.isArray(data)
      ? data
      : []

  for (const attr of attributes) {
    const rawName = String(attr?.Name ?? "")
    if (!rawName) continue
    const norm = rawName.toLowerCase()
    // Woolworths emits up to three descriptor rows per nutrient:
    //   "... - Total - NIP"       -> the real value + unit, e.g. "8.4g"
    //   "... - ValueWord - NIP"   -> value only
    //   "... - SuffixUnits - NIP" -> unit only
    // Only the "Total" row carries a usable value+unit.
    if (!norm.includes("- total -")) continue

    const isPer100 = norm.includes("per 100")
    const isPerServe = norm.includes("per serve")
    if (!isPer100 && !isPerServe) continue

    const flat = norm.replace(/[^a-z]/g, "")
    const matcher = NUTRIENT_MATCHERS.find((m) => m.test(flat))
    if (!matcher) continue

    const value = parseNumber(attr?.Value)
    const unit = String(attr?.Value ?? "").replace(/[\d.,\s]/g, "")
    const target = isPer100 ? result.per100 : result.perServe
    if (!(matcher.key in target)) {
      target[matcher.key] = { value, unit }
    }
  }
  return result
}

function toKj(entry: { value: number | null; unit: string } | undefined): number | null {
  if (!entry || entry.value == null) return null
  const unit = entry.unit.toLowerCase()
  if (unit.includes("cal") && !unit.includes("kj")) return round(entry.value * KJ_PER_KCAL, 0)
  return round(entry.value, 0)
}

function val(entry: { value: number | null } | undefined): number | null {
  return entry?.value ?? null
}

/** Extract a numeric stockcode from a URL or a raw stockcode string. */
export function extractStockcode(input: string): string | null {
  const trimmed = input.trim()
  if (!trimmed) return null
  if (/^\d+$/.test(trimmed)) return trimmed
  const match = trimmed.match(/\/productdetails\/(\d+)/i)
  if (match) return match[1]
  const loose = trimmed.match(/(\d{4,})/)
  return loose ? loose[1] : null
}

/** Parse a full Woolworths product payload into the app's unified shape. */
export function parseWoolworthsProduct(product: any, stockcode: string): ProductDetails | null {
  const name: string = product.Name ?? product.DisplayName ?? product.name ?? ""
  if (!name) return null
  const brand: string = product.Brand ?? product.brand ?? ""
  const image: string | null =
    product.LargeImageFile ?? product.MediumImageFile ?? product.SmallImageFile ?? null

  const aa = product.AdditionalAttributes ?? {}
  const { perServe, per100 } = parseNutritionalInformation(
    aa.nutritionalinformation ?? aa.NutritionalInformation ?? null,
  )

  const caloriesKj = toKj(perServe.energy)
  const caloriesKjPer100 = toKj(per100.energy)

  const explicitServing = parseNumber(aa["servingsize-total-nip"] ?? aa.servingsize ?? null)
  const derivedServing = deriveServingSize(caloriesKj, caloriesKjPer100)
  const servingNum = explicitServing ?? derivedServing

  const packageSize = String(product.PackageSize ?? product.Unit ?? "").toLowerCase()
  const isLiquid =
    packageSize.includes("ml") || packageSize.includes("litre") || /\d\s*l\b/.test(packageSize)
  const servingUnit: "g" | "ml" = isLiquid ? "ml" : "g"

  const packSizeNum = packageSize ? parsePackSize(packageSize, servingUnit) : null
  const servingsPackNum =
    packSizeNum != null && servingNum != null && servingNum > 0
      ? round(packSizeNum / servingNum, 1)
      : null

  return {
    source: "woolworths",
    name,
    brand,
    imageUrl: image,
    infoUrl: `https://www.woolworths.com.au/shop/productdetails/${stockcode}`,
    servingSize: servingNum != null ? String(servingNum) : "",
    servingUnit,
    servingsPack: servingsPackNum != null ? String(servingsPackNum) : null,
    packSize: packSizeNum != null ? String(packSizeNum) : null,
    caloriesKj,
    protein: val(perServe.protein),
    fat: val(perServe.fat),
    saturatedFat: val(perServe.satfat),
    carbs: val(perServe.carbs),
    sugars: val(perServe.sugars),
    dietaryFiber: val(perServe.fiber),
    sodium: val(perServe.sodium),
    caloriesKjPer100,
    proteinPer100: val(per100.protein),
    fatPer100: val(per100.fat),
    saturatedFatPer100: val(per100.satfat),
    carbsPer100: val(per100.carbs),
    sugarsPer100: val(per100.sugars),
    dietaryFiberPer100: val(per100.fiber),
    sodiumPer100: val(per100.sodium),
  }
}

/** Primary barcode lookup: resolve the barcode to a stockcode via search, then fetch detail. */
export function lookupWoolworthsByBarcode(barcode: string): Promise<ProductDetails | null> {
  return withDeadline(lookupWoolworthsByBarcodeInner(barcode), WOOLWORTHS_BARCODE_BUDGET_MS, null)
}

async function lookupWoolworthsByBarcodeInner(barcode: string): Promise<ProductDetails | null> {
  const jar = await createWoolworthsSession()
  const raw = await woolworthsSearchRaw(barcode, 1, jar)
  const first = raw?.[0]
  if (!first) return null
  // Woolworths nests the actual product inside a Products array within each result.
  const inner = first?.Products?.[0] ?? first
  const stockcode = inner?.Stockcode != null ? String(inner.Stockcode) : null
  if (!stockcode) return null

  const detail = await fetchWoolworthsProductWithJar(stockcode, jar)
  if (!detail.ok) return null
  return parseWoolworthsProduct(detail.product, stockcode)
}

/** Search Woolworths products by name and flatten them into list candidates. */
async function searchWoolworths(query: string, limit: number): Promise<FoodSearchResult[]> {
  const jar = await createWoolworthsSession()
  const raw = await woolworthsSearchRaw(query, Math.max(limit + 4, 12), jar)
  if (!raw) return []

  const seen = new Set<string>()
  const results: FoodSearchResult[] = []

  for (const group of raw) {
    const items: any[] =
      Array.isArray(group?.Products) && group.Products.length > 0 ? group.Products : [group]
    for (const item of items) {
      const stockcode = item?.Stockcode != null ? String(item.Stockcode) : null
      if (!stockcode || seen.has(stockcode)) continue

      const name = String(
        item?.DisplayName ?? item?.Name ?? group?.DisplayName ?? group?.Name ?? "",
      ).trim()
      if (!name) continue

      const brand = String(item?.Brand ?? group?.Brand ?? "").trim()
      const imageUrl: string | null =
        item?.MediumImageFile ??
        item?.SmallImageFile ??
        item?.LargeImageFile ??
        group?.MediumImageFile ??
        group?.SmallImageFile ??
        null
      const detail = String(item?.PackageSize ?? "").trim() || null

      seen.add(stockcode)
      results.push({
        source: "woolworths",
        id: stockcode,
        name,
        brand,
        imageUrl,
        detail,
        kcalPer100: null,
        proteinPer100: null,
        product: null,
      })
      if (results.length >= limit) return results
    }
  }
  return results
}

// ---------------------------------------------------------------------------
// Open Food Facts
// ---------------------------------------------------------------------------

function localizedText(value: unknown): string {
  if (typeof value === "string") return value.trim()
  if (value && typeof value === "object") {
    const obj = value as Record<string, unknown>
    for (const key of ["en", "en:english"]) {
      const v = obj[key]
      if (typeof v === "string" && v.trim()) return v.trim()
    }
    for (const v of Object.values(obj)) {
      if (typeof v === "string" && v.trim()) return v.trim()
    }
  }
  return ""
}

/** Join OFF brands, stripping language prefixes (e.g. "xx:Chobani" -> "Chobani"). */
function cleanBrands(value: unknown): string {
  const list = Array.isArray(value)
    ? value
    : typeof value === "string"
      ? value.split(",")
      : []
  const seen = new Set<string>()
  const names: string[] = []
  for (const raw of list) {
    if (typeof raw !== "string") continue
    const name = raw.replace(/^[a-z]{2}:/i, "").trim()
    if (!name) continue
    const key = name.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    names.push(name)
  }
  return names.join(", ")
}

function parseOffServing(product: any): { size: number | null; unit: "g" | "ml" } {
  const servingText = String(product.serving_size ?? "").toLowerCase()
  const quantityText = String(product.quantity ?? "").toLowerCase()
  const isLiquid =
    /\bml\b/.test(servingText) ||
    /\bml\b/.test(quantityText) ||
    /\d\s*l\b/.test(quantityText) ||
    quantityText.includes("litre")
  const unit: "g" | "ml" = isLiquid ? "ml" : "g"

  let size = parseNumber(product.serving_quantity)
  if (size == null && servingText) {
    // Strings like "1 serving (160 g)" or "250 ml" — take the last unit match.
    const matches = [...servingText.matchAll(/(\d+(?:[.,]\d+)?)\s*(kg|g|ml|l)\b/g)]
    const last = matches[matches.length - 1]
    if (last) {
      const value = Number(last[1].replace(",", "."))
      size = last[2] === "kg" || last[2] === "l" ? value * 1000 : value
    }
  }
  if (size == null) size = parseNumber(product.serving_size)
  return { size: size != null && size > 0 ? round(size, 1) : null, unit }
}

function parseOffNutriments(n: Record<string, any>) {
  let caloriesKjPer100: number | null = null
  const kj = parseNumber(n["energy-kj_100g"] ?? n["energy-kj"])
  const kcal = parseNumber(n["energy-kcal_100g"] ?? n["energy-kcal"])
  if (kj != null) {
    caloriesKjPer100 = round(kj, 0)
  } else if (kcal != null) {
    caloriesKjPer100 = round(kcal * KJ_PER_KCAL, 0)
  } else if (n.energy_100g != null) {
    // Legacy `energy_100g` is expressed in kJ.
    caloriesKjPer100 = parseNumber(n.energy_100g)
  }

  // OFF sodium is grams per 100g; the app stores sodium in mg.
  const sodiumGrams = parseNumber(n.sodium_100g ?? n.sodium)

  return {
    caloriesKjPer100,
    proteinPer100: parseNumber(n.proteins_100g ?? n.proteins),
    fatPer100: parseNumber(n.fat_100g ?? n.fat),
    saturatedFatPer100: parseNumber(n["saturated-fat_100g"] ?? n["saturated-fat"]),
    carbsPer100: parseNumber(n.carbohydrates_100g ?? n.carbohydrates),
    sugarsPer100: parseNumber(n.sugars_100g ?? n.sugars),
    dietaryFiberPer100: parseNumber(n.fiber_100g ?? n.fiber),
    sodiumPer100: sodiumGrams != null ? round(sodiumGrams * 1000, 0) : null,
  }
}

/** Parse a legacy v2 product payload OR a search-service hit (same field names). */
export function parseOpenFoodFactsProduct(product: any, barcode: string): ProductDetails | null {
  const name = localizedText(product.product_name) || localizedText(product.generic_name)
  if (!name) return null

  const brand = cleanBrands(product.brands ?? product.brands_tags)
  const image: string | null =
    product.image_front_url ?? product.image_url ?? product.image_front_small_url ?? null

  const per100 = parseOffNutriments(product.nutriments ?? {})
  const { size: servingNum, unit: servingUnit } = parseOffServing(product)

  const packSizeNum = product.quantity ? parsePackSize(String(product.quantity), servingUnit) : null
  const servingsPackNum =
    packSizeNum != null && servingNum != null && servingNum > 0
      ? round(packSizeNum / servingNum, 1)
      : null

  return {
    source: "openfoodfacts",
    name,
    brand,
    imageUrl: image,
    infoUrl: `https://world.openfoodfacts.org/product/${barcode}`,
    servingSize: servingNum != null ? String(servingNum) : "",
    servingUnit,
    servingsPack: servingsPackNum != null ? String(servingsPackNum) : null,
    packSize: packSizeNum != null ? String(packSizeNum) : null,
    caloriesKj: perServing(per100.caloriesKjPer100, servingNum),
    protein: perServing(per100.proteinPer100, servingNum),
    fat: perServing(per100.fatPer100, servingNum),
    saturatedFat: perServing(per100.saturatedFatPer100, servingNum),
    carbs: perServing(per100.carbsPer100, servingNum),
    sugars: perServing(per100.sugarsPer100, servingNum),
    dietaryFiber: perServing(per100.dietaryFiberPer100, servingNum),
    sodium: perServing(per100.sodiumPer100, servingNum),
    ...per100,
  }
}

/** Fallback barcode lookup: Open Food Facts v2 product endpoint. */
export async function lookupOpenFoodFacts(barcode: string): Promise<ProductDetails | null> {
  try {
    const res = await fetchWithTimeout(
      `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(barcode)}.json`,
      {
        headers: { "User-Agent": OFF_UA, Accept: "application/json" },
        cache: "no-store",
      },
      OFF_PRODUCT_TIMEOUT_MS,
    )
    if (!res.ok) {
      console.log("[v0] Open Food Facts failed:", res.status)
      return null
    }
    const json = await res.json().catch(() => null)
    if (!json || json.status !== 1 || !json.product) return null
    return parseOpenFoodFactsProduct(json.product, barcode)
  } catch (e) {
    console.log("[v0] Open Food Facts error:", e)
    return null
  }
}

/** Search Open Food Facts through the public search service (hits include nutrition). */
async function searchOpenFoodFacts(query: string, limit: number): Promise<FoodSearchResult[]> {
  try {
    const params = new URLSearchParams({
      q: query,
      page_size: String(limit),
      fields:
        "code,product_name,generic_name,brands,image_front_small_url,image_front_url,serving_size,serving_quantity,quantity,nutriments",
    })
    const res = await fetchWithTimeout(
      `https://search.openfoodfacts.org/search?${params.toString()}`,
      {
        headers: { "User-Agent": OFF_UA, Accept: "application/json" },
        cache: "no-store",
      },
      OFF_SEARCH_TIMEOUT_MS,
    )
    if (!res.ok) {
      console.log("[v0] Open Food Facts search failed:", res.status)
      return []
    }
    const json = await res.json().catch(() => null)
    const hits: any[] = Array.isArray(json?.hits) ? json.hits : []

    const seen = new Set<string>()
    const results: FoodSearchResult[] = []
    for (const hit of hits) {
      const code = String(hit?.code ?? "").trim()
      if (!/^\d{6,14}$/.test(code) || seen.has(code)) continue
      const product = parseOpenFoodFactsProduct(hit, code)
      if (!product) continue
      seen.add(code)

      const packLabel = product.packSize ? `${product.packSize}${product.servingUnit}` : null
      const servingLabel = product.servingSize ? `${product.servingSize}${product.servingUnit}` : null

      results.push({
        source: "openfoodfacts",
        id: code,
        name: product.name,
        brand: product.brand,
        imageUrl: product.imageUrl,
        detail: packLabel ?? servingLabel,
        kcalPer100:
          product.caloriesKjPer100 != null
            ? Math.round(product.caloriesKjPer100 / KJ_PER_KCAL)
            : null,
        proteinPer100:
          product.proteinPer100 != null ? Math.round(product.proteinPer100) : null,
        product,
      })
      if (results.length >= limit) break
    }
    return results
  } catch (e) {
    console.log("[v0] Open Food Facts search error:", e)
    return []
  }
}

// ---------------------------------------------------------------------------
// Aggregated search
// ---------------------------------------------------------------------------

/**
 * Search Woolworths and Open Food Facts in parallel. Both providers are
 * best-effort: a blocked or failing provider contributes nothing instead of
 * failing the whole search.
 */
export async function searchFoods(query: string, limit = 8): Promise<FoodSearchResult[]> {
  const [woolworths, openfoodfacts] = await Promise.all([
    withDeadline(searchWoolworths(query, limit), WOOLWORTHS_SEARCH_BUDGET_MS, []),
    withDeadline(searchOpenFoodFacts(query, limit), OFF_SEARCH_BUDGET_MS, []),
  ])
  return [...woolworths, ...openfoodfacts]
}
