import "server-only"
import type { LookupSource, ProductDetails } from "@/lib/food-types"

const KJ_PER_KCAL = 4.184
const OFF_UA = "NutriPath/1.0 (nutrition tracker)"

/** Loose JSON object shape for third-party product payloads. */
export type JsonObject = Record<string, unknown>

function asString(value: unknown): string {
  return value == null ? "" : String(value)
}

function asStringOrNull(value: unknown): string | null {
  return typeof value === "string" ? value : null
}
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
const WOOLWORTHS_BARCODE_BUDGET_MS = 12000
const OFF_PRODUCT_TIMEOUT_MS = 12000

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

async function woolworthsSearchRaw(term: string, pageSize: number, jar: CookieJar): Promise<JsonObject[] | null> {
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
    return Array.isArray(json?.Products) ? (json.Products as JsonObject[]) : []
  } catch (e) {
    console.log("[v0] Woolworths search error:", e)
    return null
  }
}

export type WoolworthsFetchResult =
  | { ok: true; product: JsonObject }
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
    const product = (json?.Product ?? json?.product ?? null) as JsonObject | null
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
  let data: unknown = raw
  if (typeof raw === "string") {
    try {
      data = JSON.parse(raw)
    } catch {
      return result
    }
  }
  const record = data && typeof data === "object" ? (data as JsonObject) : null
  const attributes: unknown[] = Array.isArray(record?.Attributes)
    ? (record.Attributes as unknown[])
    : Array.isArray(data)
      ? data
      : []

  for (const attr of attributes) {
    const entry = (attr && typeof attr === "object" ? attr : {}) as JsonObject
    const rawName = asString(entry.Name)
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

    const value = parseNumber(entry.Value)
    const unit = asString(entry.Value).replace(/[\d.,\s]/g, "")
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
export function parseWoolworthsProduct(product: JsonObject, stockcode: string): ProductDetails | null {
  const name = asString(product.Name ?? product.DisplayName ?? product.name)
  if (!name) return null
  const brand = asString(product.Brand ?? product.brand)
  const image: string | null = asStringOrNull(
    product.LargeImageFile ?? product.MediumImageFile ?? product.SmallImageFile,
  )

  const aa = (
    product.AdditionalAttributes && typeof product.AdditionalAttributes === "object"
      ? product.AdditionalAttributes
      : {}
  ) as JsonObject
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
  const nested = first.Products
  const inner =
    Array.isArray(nested) && nested[0] && typeof nested[0] === "object"
      ? (nested[0] as JsonObject)
      : first
  const stockcode = inner.Stockcode != null ? String(inner.Stockcode) : null
  if (!stockcode) return null

  const detail = await fetchWoolworthsProductWithJar(stockcode, jar)
  if (!detail.ok) return null
  return parseWoolworthsProduct(detail.product, stockcode)
}

// ---------------------------------------------------------------------------
// Coles
// ---------------------------------------------------------------------------

const COLES_ORIGIN = "https://www.coles.com.au"
// Coles' own product tiles load from this CDN. `imageUris[0].uri` is relative
// ("/4/439693.jpg") and maps to `<cdn>/productimages/4/439693.jpg`.
const COLES_IMAGE_CDN = "https://cdn.productimages.coles.com.au/productimages"
const COLES_SCRAPE_TIMEOUT_MS = 25000

function parseUrl(input: string): URL | null {
  const trimmed = input.trim()
  if (!trimmed) return null
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`
  try {
    return new URL(withScheme)
  } catch {
    return null
  }
}

function hostMatches(hostname: string, domain: string): boolean {
  const host = hostname.toLowerCase()
  return host === domain || host.endsWith(`.${domain}`)
}

export function isWoolworthsUrl(input: string): boolean {
  const url = parseUrl(input)
  return url != null && hostMatches(url.hostname, "woolworths.com.au")
}

export function isColesUrl(input: string): boolean {
  const url = parseUrl(input)
  return url != null && hostMatches(url.hostname, "coles.com.au")
}

/**
 * Reduce a pasted Coles link to the canonical product URL with tracking
 * parameters and fragments removed. Returns null when it is not a product page.
 */
export function cleanColesProductUrl(input: string): string | null {
  const url = parseUrl(input)
  if (!url || !hostMatches(url.hostname, "coles.com.au")) return null
  const path = url.pathname.replace(/\/+$/, "")
  if (!/^\/product\/[a-z0-9][a-z0-9-]*$/i.test(path)) return null
  return `${COLES_ORIGIN}${path}`
}

/**
 * Build a Scrape.do request URL from the project's existing integration
 * (`WOOLWORTHS_PROXY_URL` holds a Scrape.do template with the API token).
 * Coles sits behind Imperva, so its requests force residential proxies
 * (`super`), Australian geo (`geoCode`) and JS rendering (`render`).
 */
function scrapeDoUrl(targetUrl: string, options: { render?: boolean } = {}): string | null {
  const template = process.env.WOOLWORTHS_PROXY_URL
  if (!template) return null
  let url: URL
  try {
    url = new URL(template.replace("{url}", encodeURIComponent(targetUrl)))
  } catch {
    return null
  }
  url.searchParams.set("url", targetUrl)
  url.searchParams.set("super", "true")
  url.searchParams.set("geoCode", "au")
  if (options.render) url.searchParams.set("render", "true")
  return url.toString()
}

/** Pull `props.pageProps.product` out of a Coles page's `__NEXT_DATA__` script. */
export function extractColesPageProduct(html: string): JsonObject | null {
  const match = html.match(/<script[^>]*\bid=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i)
  if (!match) return null
  let data: unknown
  try {
    data = JSON.parse(match[1])
  } catch {
    return null
  }
  const pageProps = (data as { props?: { pageProps?: { product?: unknown } } } | null)?.props?.pageProps
  return asRecord(pageProps?.product)
}

export type ColesFetchResult =
  | { ok: true; product: JsonObject }
  | { ok: false; status: number } // status 0: Scrape.do is not configured

/** Fetch a Coles product page through Scrape.do and return its page product JSON. */
export async function fetchColesProduct(productUrl: string): Promise<ColesFetchResult> {
  const scrapeUrl = scrapeDoUrl(productUrl, { render: true })
  if (!scrapeUrl) return { ok: false, status: 0 }
  try {
    const res = await fetchWithTimeout(
      scrapeUrl,
      { headers: { Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8" }, cache: "no-store" },
      COLES_SCRAPE_TIMEOUT_MS,
    )
    if (!res.ok) {
      console.log("[v0] Coles scrape failed:", res.status)
      return { ok: false, status: res.status }
    }
    const html = await res.text()
    const product = extractColesPageProduct(html)
    if (!product) {
      console.log("[v0] Coles scrape returned a page without __NEXT_DATA__ product data")
      return { ok: false, status: 422 }
    }
    return { ok: true, product }
  } catch (e) {
    console.log("[v0] Coles scrape error:", e instanceof Error ? e.message : e)
    return { ok: false, status: 502 }
  }
}

function asRecord(value: unknown): JsonObject | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as JsonObject) : null
}

type ColesNutrient = { value: number | null }
type ColesNutrition = {
  perServe: Record<string, ColesNutrient>
  per100: Record<string, ColesNutrient>
}

// Most specific matchers first: saturated fat before total fat, sugars before
// carbohydrate. Coles names rows like "Fat - Total", "Fat - Saturated",
// "Sugars - Total", "Energy (kJ)", "Energy (Cal)", "Dietary Fibre".
const COLES_NUTRIENT_MATCHERS: { key: string; test: (n: string) => boolean }[] = [
  { key: "energy", test: (n) => n.includes("energy") && n.includes("kj") },
  { key: "protein", test: (n) => n.includes("protein") },
  { key: "satfat", test: (n) => n.includes("saturated") },
  { key: "fat", test: (n) => n.includes("fat") },
  { key: "sugars", test: (n) => n.includes("sugar") },
  { key: "carbs", test: (n) => n.includes("carbohydrate") },
  { key: "fiber", test: (n) => n.includes("fibre") || n.includes("fiber") },
  { key: "sodium", test: (n) => n.includes("sodium") },
]

type ColesNutritionRow = { name: string; value: unknown; per100: unknown }
type ColesNutritionSection = { title: string; rows: ColesNutritionRow[] }

function colesRowFrom(record: JsonObject): ColesNutritionRow | null {
  const name = asString(record.nutrient ?? record.name ?? record.label).trim()
  if (!name) return null
  return {
    name,
    value: record.value ?? record.perServing ?? record.perServe ?? record.amount,
    per100: record.per100 ?? record.per100g ?? record.per100ml,
  }
}

function toColesNutritionSections(value: unknown): ColesNutritionSection[] {
  const entries = Array.isArray(value) ? value : [value]
  const sections: ColesNutritionSection[] = []
  for (const entry of entries) {
    const record = asRecord(entry)
    if (!record) continue
    const nested = record.nutrients ?? record.rows ?? record.values
    const rowRecords = Array.isArray(nested) ? nested.map(asRecord).filter((r): r is JsonObject => r != null) : null
    if (rowRecords) {
      const rows = rowRecords.map(colesRowFrom).filter((r): r is ColesNutritionRow => r != null)
      if (rows.length > 0) {
        sections.push({ title: asString(record.title ?? record.name ?? record.subtitle), rows })
      }
      continue
    }
    const row = colesRowFrom(record)
    if (row) sections.push({ title: "", rows: [row] })
  }
  // A flat list of nutrient rows (no per-serving / per-100 grouping) arrives as
  // many untitled sections; collapse them into one.
  if (sections.length > 1 && sections.every((s) => !s.title)) {
    return [{ title: "", rows: sections.flatMap((s) => s.rows) }]
  }
  return sections
}

/**
 * Coles keeps the NIP under `product.nutrition.breakdown` (sections titled
 * "Per Serving" / "Per 100g/ml"). Older payloads expose it under
 * `additionalInfo.nutritionalInformation`, so both are checked.
 */
function colesNutritionSections(product: JsonObject): ColesNutritionSection[] {
  const nutrition = asRecord(product.nutrition)
  const additional = asRecord(product.additionalInfo)
  const candidates: unknown[] = [
    nutrition?.breakdown,
    nutrition?.nutrientsTable,
    Array.isArray(product.nutrition) ? product.nutrition : null,
    additional?.nutritionalInformation,
    product.nutritionalInformation,
  ]
  for (const candidate of candidates) {
    if (!candidate) continue
    const sections = toColesNutritionSections(candidate)
    if (sections.length > 0) return sections
  }
  return []
}

function parseColesNutrientValue(key: string, raw: unknown): ColesNutrient {
  const text = asString(raw)
  const parsed = parseNumber(text)
  if (parsed == null) return { value: null }
  const unit = text.replace(/[\d.,\s<-]/g, "").toLowerCase()
  // Normalise to the app's units: energy in kJ, sodium in mg, the rest grams.
  if (key === "energy" && unit.includes("cal") && !unit.includes("kj")) {
    return { value: round(parsed * KJ_PER_KCAL, 0) }
  }
  if (key === "sodium" && unit === "g") return { value: round(parsed * 1000, 1) }
  return { value: parsed }
}

function parseColesNutrition(product: JsonObject): ColesNutrition {
  const result: ColesNutrition = { perServe: {}, per100: {} }
  for (const section of colesNutritionSections(product)) {
    const title = section.title.toLowerCase()
    const isPer100 = title.includes("100")
    const isPerServe = title.includes("serv") || title.includes("serve")
    for (const row of section.rows) {
      const flat = row.name.toLowerCase().replace(/[^a-z]/g, "")
      const matcher = COLES_NUTRIENT_MATCHERS.find((m) => m.test(flat))
      if (!matcher) continue
      if (isPer100 || isPerServe) {
        const target = isPer100 ? result.per100 : result.perServe
        if (!(matcher.key in target)) target[matcher.key] = parseColesNutrientValue(matcher.key, row.value)
        continue
      }
      // Untitled row: only usable when it carries a separate per-100 value.
      if (row.per100 != null) {
        if (!(matcher.key in result.per100)) {
          result.per100[matcher.key] = parseColesNutrientValue(matcher.key, row.per100)
        }
        if (!(matcher.key in result.perServe)) {
          result.perServe[matcher.key] = parseColesNutrientValue(matcher.key, row.value)
        }
      }
    }
  }
  return result
}

function isLiquidMeasure(text: string): boolean {
  const t = text.toLowerCase()
  return /(?:^|[^a-z])(?:ml|l)(?:$|[^a-z])/.test(t) || t.includes("litre")
}

function colesImageUrl(product: JsonObject): string | null {
  const images = Array.isArray(product.imageUris) ? product.imageUris : []
  for (const entry of images) {
    const uri = asString(asRecord(entry)?.uri).trim()
    if (!uri) continue
    if (/^https?:\/\//i.test(uri)) return uri
    const path = uri.startsWith("/") ? uri : `/${uri}`
    if (/^\/\d+\/\d+\.(?:jpe?g|png|webp)$/i.test(path)) return `${COLES_IMAGE_CDN}${path}`
    return `${COLES_ORIGIN}${path}`
  }
  return null
}

/** Parse a Coles `pageProps.product` payload into the app's unified shape. */
export function parseColesProduct(product: JsonObject, pageUrl: string): ProductDetails | null {
  const name = asString(product.name).trim()
  if (!name) return null

  const brand = asString(product.brand ?? asRecord(product.brandDetails)?.name).trim()
  const sizeRaw = asString(product.size).trim()
  const nutritionRaw = asRecord(product.nutrition)
  const servingRaw = asString(nutritionRaw?.servingSize).trim()

  const servingUnit: "g" | "ml" =
    isLiquidMeasure(servingRaw) || isLiquidMeasure(sizeRaw) ? "ml" : "g"

  const servingNum = parsePackSize(servingRaw, servingUnit)
  const packNum = parsePackSize(sizeRaw, servingUnit)
  const parsedServings = parseNumber(nutritionRaw?.servingsPerPackage)
  const servingsPackNum =
    parsedServings ??
    (packNum != null && servingNum != null && servingNum > 0 ? round(packNum / servingNum, 1) : null)
  const packSizeNum =
    packNum ?? (servingsPackNum != null && servingNum != null ? round(servingsPackNum * servingNum, 1) : null)

  const nip = parseColesNutrition(product)
  const panelMissing = Object.keys(nip.perServe).length === 0 && Object.keys(nip.per100).length === 0

  // Prefer the panel's own column; scale from the other column when one is missing.
  const serve = (key: string): number | null => {
    const own = nip.perServe[key]?.value
    if (own != null) return own
    return perServing(nip.per100[key]?.value ?? null, servingNum)
  }
  const hundred = (key: string): number | null => {
    const own = nip.per100[key]?.value
    if (own != null) return own
    const perServeValue = nip.perServe[key]?.value
    if (perServeValue == null || servingNum == null || servingNum <= 0) return null
    return round((perServeValue * 100) / servingNum, 1)
  }

  return {
    source: "coles",
    name,
    brand,
    imageUrl: colesImageUrl(product),
    infoUrl: pageUrl,
    servingSize: servingNum != null ? String(servingNum) : "",
    servingUnit,
    servingsPack: servingsPackNum != null ? String(round(servingsPackNum, 1)) : null,
    packSize: packSizeNum != null ? String(round(packSizeNum, 1)) : null,
    caloriesKj: serve("energy"),
    protein: serve("protein"),
    fat: serve("fat"),
    saturatedFat: serve("satfat"),
    carbs: serve("carbs"),
    sugars: serve("sugars"),
    dietaryFiber: serve("fiber"),
    sodium: serve("sodium"),
    caloriesKjPer100: hundred("energy"),
    proteinPer100: hundred("protein"),
    fatPer100: hundred("fat"),
    saturatedFatPer100: hundred("satfat"),
    carbsPer100: hundred("carbs"),
    sugarsPer100: hundred("sugars"),
    dietaryFiberPer100: hundred("fiber"),
    sodiumPer100: hundred("sodium"),
    ...(panelMissing ? { nutritionPanelMissing: true } : {}),
  }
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

function metricQuantity(size: number | null, unit: string) {
  if (size == null || size <= 0) return null
  if (unit === "kg" || unit === "g") {
    return { size: size * (unit === "kg" ? 1000 : 1), unit: "g" as const }
  }
  if (unit === "ml" || unit === "l" || /^litres?$/.test(unit)) {
    return { size: size * (unit === "ml" ? 1 : 1000), unit: "ml" as const }
  }
  return null
}

function parseOffQuantityLabel(label: unknown, multipack = false) {
  // Require a metric unit so counts like "2 biscuits" don't become 2 grams.
  const matches = asString(label).toLowerCase().matchAll(/(?:(\d+)\s*[x×]\s*)?(\d+(?:[.,]\d+)?)\s*(kg|g|ml|l|litres?)\b/g)
  const last = [...matches].at(-1)
  if (!last) return null
  const count = multipack && last[1] ? Number(last[1]) : 1
  return metricQuantity(count * Number(last[2].replace(",", ".")), last[3])
}

function parseOffNutriments(n: JsonObject, basis: unknown, servingSize: number | null) {
  function read(key: string, column: "100g" | "serving") {
    return parseNumber(n[`${key}_${column}`]) ?? (basis === column ? parseNumber(n[key]) : null)
  }

  function readEnergy(column: "100g" | "serving") {
    // OFF's generic energy field is in kJ, as is the app's energy field.
    const kj = read("energy-kj", column) ?? read("energy", column)
    const kcal = read("energy-kcal", column)
    return kj ?? (kcal == null ? null : round(kcal * KJ_PER_KCAL, 0))
  }

  function readPair(readValue: (column: "100g" | "serving") => number | null) {
    const per100 = readValue("100g")
    const serving = readValue("serving")
    return {
      serving: serving ?? perServing(per100, servingSize),
      per100: per100 ?? (serving != null && servingSize != null ? round(serving * 100 / servingSize, 1) : null),
    }
  }

  const energy = readPair(readEnergy)
  const protein = readPair((column) => read("proteins", column))
  const fat = readPair((column) => read("fat", column))
  const saturatedFat = readPair((column) => read("saturated-fat", column))
  const carbs = readPair((column) => read("carbohydrates", column))
  const sugars = readPair((column) => read("sugars", column))
  const fiber = readPair((column) => read("fiber", column))
  const sodium = readPair((column) => {
    const grams = read("sodium", column)
    return grams == null ? null : round(grams * 1000, 1)
  })

  return {
    caloriesKj: energy.serving,
    protein: protein.serving,
    fat: fat.serving,
    saturatedFat: saturatedFat.serving,
    carbs: carbs.serving,
    sugars: sugars.serving,
    dietaryFiber: fiber.serving,
    sodium: sodium.serving,
    caloriesKjPer100: energy.per100,
    proteinPer100: protein.per100,
    fatPer100: fat.per100,
    saturatedFatPer100: saturatedFat.per100,
    carbsPer100: carbs.per100,
    sugarsPer100: sugars.per100,
    dietaryFiberPer100: fiber.per100,
    sodiumPer100: sodium.per100,
  }
}

/** Parse a v2 product payload. */
export function parseOpenFoodFactsProduct(product: JsonObject, barcode: string): ProductDetails | null {
  const name = localizedText(product.product_name) || localizedText(product.generic_name)
  if (!name) return null

  const brand = cleanBrands(product.brands ?? product.brands_tags)
  const image: string | null = asStringOrNull(
    product.image_front_url ?? product.image_url ?? product.image_front_small_url,
  )

  const nutriments = (
    product.nutriments && typeof product.nutriments === "object" ? product.nutriments : {}
  ) as JsonObject
  const serving = metricQuantity(parseNumber(product.serving_quantity), asString(product.serving_quantity_unit).trim().toLowerCase())
    ?? parseOffQuantityLabel(product.serving_size)
    ?? parseOffQuantityLabel(product.serving_size_imported)
  const pack = metricQuantity(parseNumber(product.product_quantity), asString(product.product_quantity_unit).trim().toLowerCase())
    ?? parseOffQuantityLabel(product.quantity, true)
    ?? parseOffQuantityLabel(product.quantity_imported, true)
  const servingUnit = serving?.unit ?? pack?.unit ?? "g"
  const servingNum = serving?.size ?? null
  const packSizeNum = pack?.unit === servingUnit ? pack.size : null
  const servingsPackNum = packSizeNum != null && servingNum != null ? round(packSizeNum / servingNum, 1) : null
  const nutrition = parseOffNutriments(nutriments, product.nutrition_data_per ?? product.nutrition_data_per_imported, servingNum)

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
    ...nutrition,
  }
}

const barcodeDetailFields = [
  "servingSize", "packSize",
  "caloriesKj", "protein", "carbs", "fat",
  "caloriesKjPer100", "proteinPer100", "carbsPer100", "fatPer100",
] as const satisfies readonly (keyof ProductDetails)[]

function countBarcodeDetails(product: ProductDetails) {
  return barcodeDetailFields.filter((field) => product[field] != null && product[field] !== "").length
}

export async function lookupBarcodeProduct(barcode: string, source?: LookupSource): Promise<ProductDetails | null> {
  if (source === "openfoodfacts") return lookupOpenFoodFacts(barcode)

  const woolworths = await lookupWoolworthsByBarcode(barcode)
  if (source === "woolworths") return woolworths
  if (!woolworths) return lookupOpenFoodFacts(barcode)

  const primaryDetails = countBarcodeDetails(woolworths)
  if (primaryDetails === barcodeDetailFields.length) return woolworths

  // Keep each label together: mixing nutrients from different sources can mix serving bases.
  const openFoodFacts = await lookupOpenFoodFacts(barcode)
  return openFoodFacts && countBarcodeDetails(openFoodFacts) > primaryDetails ? openFoodFacts : woolworths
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
