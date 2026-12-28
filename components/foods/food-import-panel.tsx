"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { BarcodeScanner } from "@/components/foods/barcode-scanner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import type { FoodSearchResult, ProductDetails } from "@/lib/food-types"
import { cn } from "@/lib/utils"
import { toast } from "sonner"
import { ArrowDown, Loader2, ScanBarcode, Search, UtensilsCrossed } from "lucide-react"

type QueryMode = "search" | "url" | "barcode" | "stockcode"

function classifyQuery(raw: string): QueryMode {
  const value = raw.trim()
  if (!value) return "search"
  if (/^https?:\/\//i.test(value) || /woolworths\.com\.au\//i.test(value)) return "url"
  if (/^\d+$/.test(value)) return value.length >= 8 ? "barcode" : "stockcode"
  return "search"
}

function normalizeQuery(raw: string): string {
  return raw.replace(/\s+/g, " ").trim()
}

const HINTS: Record<QueryMode, string> = {
  search: "Search Woolworths and Open Food Facts by name, or scan a barcode.",
  url: "Press Enter to import this Woolworths product.",
  barcode: "Press Enter to look up this barcode on Woolworths, then Open Food Facts.",
  stockcode: "Press Enter to import this Woolworths stockcode.",
}

const fieldInput =
  "h-11 rounded-md border-0 bg-inset px-3.5 text-sm shadow-none placeholder:text-faint focus-visible:ring-2 focus-visible:ring-ring/40"

type Props = {
  initialQuery?: string
  onApply: (product: ProductDetails) => void
}

export function FoodImportPanel({ initialQuery, onApply }: Props) {
  const [query, setQuery] = useState(initialQuery ?? "")
  const [results, setResults] = useState<FoodSearchResult[]>([])
  const [searching, setSearching] = useState(false)
  const [searchedFor, setSearchedFor] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [lookingUp, setLookingUp] = useState(false)
  const [resolvingId, setResolvingId] = useState<string | null>(null)
  const [scannerOpen, setScannerOpen] = useState(false)

  const abortRef = useRef<AbortController | null>(null)
  const lastRequestedRef = useRef<string | null>(null)

  const mode = classifyQuery(query)
  const term = normalizeQuery(query)
  const busy = searching || lookingUp || resolvingId !== null

  const runSearch = useCallback(async (searchTerm: string) => {
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller
    lastRequestedRef.current = searchTerm
    setSearching(true)
    setError(null)
    try {
      const res = await fetch("/api/foods/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: searchTerm }),
        signal: controller.signal,
      })
      const data = await res.json().catch(() => null)
      if (controller.signal.aborted) return
      if (!res.ok) throw new Error(data?.error ?? "Search failed")
      setResults(Array.isArray(data?.results) ? (data.results as FoodSearchResult[]) : [])
      setSearchedFor(searchTerm)
    } catch (err) {
      if (controller.signal.aborted) return
      console.log("[v0] Food search failed:", err)
      setResults([])
      setSearchedFor(searchTerm)
      setError(
        err instanceof Error && err.message !== "Search failed"
          ? err.message
          : "Search failed. Check your connection and try again.",
      )
    } finally {
      if (!controller.signal.aborted) setSearching(false)
    }
  }, [])

  // Debounced live search while typing a food name.
  useEffect(() => {
    abortRef.current?.abort()
    abortRef.current = null
    lastRequestedRef.current = null

    if (mode !== "search" || term.length < 2) {
      setResults([])
      setSearchedFor(null)
      setError(null)
      setSearching(false)
      return
    }

    setResults([])
    setSearchedFor(null)
    setError(null)
    setSearching(true)
    const timer = window.setTimeout(() => {
      if (lastRequestedRef.current === term) return
      void runSearch(term)
    }, 450)
    return () => window.clearTimeout(timer)
  }, [query, mode, term, runSearch])

  useEffect(() => () => abortRef.current?.abort(), [])

  function applyProduct(product: ProductDetails, toastId?: string | number) {
    onApply(product)
    toast.success(
      product.source === "woolworths"
        ? "Found on Woolworths and filled in the details."
        : "Found on Open Food Facts and filled in the details.",
      toastId ? { id: toastId } : undefined,
    )
  }

  async function fetchWoolworthsImport(value: string): Promise<ProductDetails> {
    const res = await fetch("/api/woolies/import", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query: value }),
    })
    const data = await res.json().catch(() => null)
    if (!res.ok) throw new Error(data?.error ?? "Import failed")
    return { ...(data.product as Omit<ProductDetails, "source">), source: "woolworths" }
  }

  async function lookupBarcode(barcode: string) {
    setLookingUp(true)
    const pending = toast.loading(`Looking up barcode ${barcode}...`)
    try {
      const res = await fetch("/api/food/lookup-barcode", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ barcode }),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok) throw new Error(data?.error ?? "Barcode lookup failed")
      applyProduct(data.product as ProductDetails, pending)
    } catch (err) {
      console.log("[v0] Barcode lookup failed:", err)
      toast.error(
        err instanceof Error && err.message !== "Barcode lookup failed"
          ? err.message
          : "Product barcode not found. Try entering a URL or manual entry.",
        { id: pending },
      )
    } finally {
      setLookingUp(false)
    }
  }

  async function runPrimary() {
    if (busy) return
    if (!term) {
      toast.error("Search for a food, enter a barcode, or paste a Woolworths link.")
      return
    }
    if (mode === "search") {
      if (term.length < 2) {
        toast.error("Type at least 2 characters to search.")
        return
      }
      void runSearch(term)
      return
    }
    if (mode === "barcode") {
      await lookupBarcode(term)
      return
    }

    setLookingUp(true)
    try {
      const product = await fetchWoolworthsImport(term)
      applyProduct(product)
    } catch (err) {
      console.log("[v0] Woolworths import failed:", err)
      toast.error(
        err instanceof Error && err.message !== "Import failed"
          ? err.message
          : "Failed to fetch Woolworths product. Please check the URL.",
      )
    } finally {
      setLookingUp(false)
    }
  }

  async function selectResult(item: FoodSearchResult) {
    if (item.product) {
      applyProduct(item.product)
      return
    }
    if (busy) return
    setResolvingId(item.id)
    try {
      const product = await fetchWoolworthsImport(item.id)
      applyProduct(product)
    } catch (err) {
      console.log("[v0] Woolworths import failed:", err)
      toast.error(
        err instanceof Error && err.message !== "Import failed"
          ? err.message
          : "Could not load that Woolworths product. Try another result.",
      )
    } finally {
      setResolvingId(null)
    }
  }

  const primaryLabel = mode === "search" ? "Search" : mode === "barcode" ? "Look up" : "Import"
  const showEmpty =
    mode === "search" &&
    term.length >= 2 &&
    !searching &&
    !error &&
    searchedFor === term &&
    results.length === 0

  return (
    <div className="rounded-lg bg-inset p-4 sm:p-5">
      <div className="mb-3 flex items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-sm font-bold text-foreground">
          <ArrowDown className="size-4" />
          Find a food
        </p>
        <span className="text-[11px] font-semibold text-faint">Woolworths · Open Food Facts</span>
      </div>

      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-faint" />
          <Input
            id="food-import-search"
            aria-label="Search foods by name, barcode, or Woolworths URL"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                if (e.nativeEvent.isComposing || e.keyCode === 229) return
                e.preventDefault()
                void runPrimary()
              }
            }}
            placeholder="Search foods, or paste a Woolworths link"
            disabled={lookingUp}
            className={cn(fieldInput, "bg-background/60 pl-10")}
          />
        </div>
        <div className="flex gap-2.5">
          <Button
            type="button"
            className="h-11 flex-1 rounded-xl px-5 font-semibold sm:flex-none"
            onClick={() => void runPrimary()}
            disabled={busy}
          >
            {busy ? <Loader2 data-icon="inline-start" className="animate-spin" /> : null}
            {primaryLabel}
          </Button>
          <Button
            type="button"
            variant="outline"
            className="h-11 flex-1 rounded-xl border-border/70 px-5 font-semibold sm:flex-none"
            onClick={() => setScannerOpen(true)}
            disabled={lookingUp || resolvingId !== null}
          >
            <ScanBarcode data-icon="inline-start" />
            Scan barcode
          </Button>
        </div>
      </div>

      <p className="mt-3 text-xs text-faint">{HINTS[mode]}</p>

      <p role="status" aria-live="polite" className="sr-only">
        {searching
          ? "Searching for foods"
          : results.length > 0
            ? `${results.length} foods found`
            : ""}
      </p>

      {error ? (
        <p className="mt-3 rounded-lg bg-destructive/10 px-3 py-2.5 text-xs text-destructive">
          {error}
        </p>
      ) : null}

      {searching && results.length === 0 ? (
        <div className="mt-3 flex items-center gap-2 rounded-lg bg-background/40 px-3 py-3 text-xs text-muted-foreground">
          <Loader2 className="size-4 animate-spin" />
          Searching Woolworths and Open Food Facts…
        </div>
      ) : null}

      {showEmpty ? (
        <p className="mt-3 rounded-lg bg-background/40 px-3 py-3 text-xs text-muted-foreground">
          No matching foods found. Try a different name, scan a barcode, or paste a Woolworths
          link.
        </p>
      ) : null}

      {results.length > 0 ? (
        <ul
          aria-label="Search results"
          className="mt-3 flex max-h-72 flex-col divide-y divide-border/40 overflow-y-auto rounded-lg border border-border/60 bg-background/40"
        >
          {results.map((item) => {
            const key = `${item.source}-${item.id}`
            const rowBusy = resolvingId === item.id
            return (
              <li key={key}>
                <button
                  type="button"
                  onClick={() => void selectResult(item)}
                  disabled={busy}
                  className="flex w-full items-center gap-3 px-3 py-2.5 text-left transition-colors hover:bg-white/[0.06] disabled:cursor-default disabled:opacity-60"
                >
                  <span className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-md bg-track">
                    {item.imageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={item.imageUrl}
                        alt=""
                        loading="lazy"
                        className="size-full object-cover"
                      />
                    ) : (
                      <UtensilsCrossed className="size-4 text-faint" />
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-foreground">
                      {item.name}
                    </span>
                    <span className="block truncate text-xs text-faint">
                      {[item.brand, item.detail].filter(Boolean).join(" · ") ||
                        (item.source === "woolworths" ? "Woolworths" : "Open Food Facts")}
                    </span>
                  </span>
                  {item.kcalPer100 != null ? (
                    <span className="hidden shrink-0 text-right text-xs tabular-nums text-muted-foreground sm:block">
                      {item.kcalPer100} kcal
                      <span className="block text-[10.5px] text-faint">
                        per 100{item.product?.servingUnit ?? "g"}
                      </span>
                    </span>
                  ) : null}
                  <span
                    className={cn(
                      "shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-bold",
                      item.source === "woolworths"
                        ? "bg-accent text-accent-foreground"
                        : "bg-track text-muted-foreground",
                    )}
                  >
                    {item.source === "woolworths" ? "Woolworths" : "Open Food Facts"}
                  </span>
                  {rowBusy ? (
                    <Loader2 className="size-4 shrink-0 animate-spin text-muted-foreground" />
                  ) : null}
                </button>
              </li>
            )
          })}
        </ul>
      ) : null}

      <BarcodeScanner
        open={scannerOpen}
        onOpenChange={setScannerOpen}
        onDetected={(code) => void lookupBarcode(code)}
      />
    </div>
  )
}
