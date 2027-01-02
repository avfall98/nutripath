"use client"

import { useState } from "react"
import dynamic from "next/dynamic"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import type { ProductDetails } from "@/lib/food-types"
import { cn } from "@/lib/utils"
import { toast } from "sonner"
import { Link2, Loader2, ScanBarcode } from "lucide-react"

// The scanner (and its @zxing/library dependency) is only downloaded once the
// user opens it.
const BarcodeScanner = dynamic(
  () => import("@/components/foods/barcode-scanner").then((m) => m.BarcodeScanner),
  { ssr: false },
)

const fieldInput =
  "h-11 rounded-md border-0 bg-inset px-3.5 text-sm shadow-none placeholder:text-faint focus-visible:ring-2 focus-visible:ring-ring/40"

const BARCODE_PATTERN = /^\d{8,14}$/
const URL_PATTERN = /^https?:\/\//i
const WOOLWORTHS_PATTERN = /woolworths\.com\.au\//i
const COLES_PATTERN = /coles\.com\.au\//i
const STOCKCODE_PATTERN = /^\d{1,7}$/

function isUrlHost(value: string, domain: string): boolean {
  try {
    const host = new URL(value).hostname.toLowerCase()
    return host === domain || host.endsWith(`.${domain}`)
  } catch {
    return false
  }
}

type Props = {
  onApply: (product: ProductDetails) => void
}

export function FoodImportPanel({ onApply }: Props) {
  const [query, setQuery] = useState("")
  const [lookingUp, setLookingUp] = useState(false)
  const [scannerOpen, setScannerOpen] = useState(false)

  const value = query.replace(/\s+/g, " ").trim()
  const isBarcode = BARCODE_PATTERN.test(value)
  const isLink = URL_PATTERN.test(value) || WOOLWORTHS_PATTERN.test(value) || COLES_PATTERN.test(value)
  const isStockcode = STOCKCODE_PATTERN.test(value)
  const isColesLink = COLES_PATTERN.test(value)

  function applyProduct(product: ProductDetails, toastId?: string | number) {
    onApply(product)
    const toastOptions = toastId ? { id: toastId } : undefined
    if (product.source === "coles") {
      if (product.nutritionPanelMissing) {
        toast.warning("Product details imported, but no nutrition panel was listed on Coles.", toastOptions)
      } else {
        toast.success("Found on Coles and filled in the details.", toastOptions)
      }
      return
    }
    toast.success(
      product.source === "woolworths"
        ? "Found on Woolworths and filled in the details."
        : "Found on Open Food Facts and filled in the details.",
      toastOptions,
    )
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

  async function runImport() {
    if (lookingUp) return
    if (!value) {
      toast.error("Paste a Woolworths or Coles product link, or scan a barcode.")
      return
    }
    if (isBarcode) {
      await lookupBarcode(value)
      return
    }
    if (!isLink && !isStockcode) {
      toast.error("Paste a Woolworths or Coles product link, or scan a barcode.")
      return
    }

    const fromColes = isColesLink || isUrlHost(value, "coles.com.au")
    setLookingUp(true)
    const pending = toast.loading(fromColes ? "Importing from Coles..." : "Importing from Woolworths...")
    try {
      const res = await fetch("/api/food/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: value }),
      })
      const data = await res.json().catch(() => null)
      if (!res.ok) throw new Error(data?.error ?? "Import failed")
      applyProduct(data.product as ProductDetails, pending)
    } catch (err) {
      console.log("[v0] Product import failed:", err)
      toast.error(
        err instanceof Error && err.message !== "Import failed"
          ? err.message
          : fromColes
            ? "Failed to fetch Coles product. Please check the URL."
            : "Failed to fetch Woolworths product. Please check the URL.",
        { id: pending },
      )
    } finally {
      setLookingUp(false)
    }
  }

  return (
    <div className="rounded-lg bg-inset p-4 sm:p-5">
      <div className="mb-3 flex items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-sm font-bold text-foreground">
          <Link2 className="size-4" />
          Import a food
        </p>
        <span className="text-[11px] font-semibold text-faint">Woolworths / Coles link · Barcode</span>
      </div>

      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Link2 className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-faint" />
          <Input
            id="food-import-url"
            aria-label="Woolworths or Coles product link, or barcode"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                if (e.nativeEvent.isComposing || e.keyCode === 229) return
                e.preventDefault()
                void runImport()
              }
            }}
            placeholder="Paste a Woolworths or Coles product link"
            disabled={lookingUp}
            className={cn(fieldInput, "bg-background/60 pl-10")}
          />
        </div>
        <div className="flex gap-2.5">
          <Button
            type="button"
            className="h-11 flex-1 rounded-xl px-5 font-semibold sm:flex-none"
            onClick={() => void runImport()}
            disabled={lookingUp}
          >
            {lookingUp ? <Loader2 data-icon="inline-start" className="animate-spin" /> : null}
            {isBarcode ? "Look up" : "Import"}
          </Button>
          <Button
            type="button"
            variant="outline"
            className="h-11 flex-1 rounded-xl border-border/70 px-5 font-semibold sm:flex-none"
            onClick={() => setScannerOpen(true)}
            disabled={lookingUp}
          >
            <ScanBarcode data-icon="inline-start" />
            Scan barcode
          </Button>
        </div>
      </div>

      <p className="mt-3 text-xs text-faint">
        {isBarcode
          ? "Press Enter to look up this barcode."
          : "Paste a Woolworths or Coles product link to autofill the form, or scan a barcode."}
      </p>

      <p role="status" aria-live="polite" className="sr-only">
        {lookingUp ? "Looking up product details" : ""}
      </p>

      {scannerOpen ? (
        <BarcodeScanner
          open={scannerOpen}
          onOpenChange={setScannerOpen}
          onDetected={(code) => void lookupBarcode(code)}
        />
      ) : null}
    </div>
  )
}
