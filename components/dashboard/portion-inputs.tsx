"use client"

import { round } from "@/lib/format"
import { SERVING_PRESETS, formatQuantity, formatServings, servingUnit, weightPresets } from "@/lib/portions"
import { cn } from "@/lib/utils"

const CHIP =
  "rounded-full px-2.5 py-1 text-[12px] font-bold tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
const CHIP_ACTIVE = "bg-primary text-primary-foreground"
const CHIP_IDLE = "bg-inset text-muted-foreground hover:bg-inset-hover hover:text-foreground"

export function ServingPresets({
  value,
  onChange,
  presets = SERVING_PRESETS,
  className,
}: {
  value: string | number
  onChange: (value: string) => void
  presets?: number[]
  className?: string
}) {
  const current = typeof value === "number" ? value : Number(value)
  return (
    <div className={cn("flex flex-wrap items-center gap-1.5", className)} role="group" aria-label="Quick serving sizes">
      {presets.map((preset) => {
        const active = Number.isFinite(current) && round(current, 2) === preset
        return (
          <button
            key={preset}
            type="button"
            aria-pressed={active}
            aria-label={`Set to ${preset} serving${preset === 1 ? "" : "s"}`}
            onClick={() => onChange(String(preset))}
            className={cn(CHIP, active ? CHIP_ACTIVE : CHIP_IDLE)}
          >
            {formatServings(preset)}
          </button>
        )
      })}
    </div>
  )
}

export function WeightPresets({
  servingSize,
  value,
  onChange,
  className,
}: {
  servingSize: string | null | undefined
  value: string | number
  onChange: (value: string) => void
  className?: string
}) {
  const presets = weightPresets(servingSize)
  if (presets.length === 0) return null
  const unit = servingUnit(servingSize)
  const current = typeof value === "number" ? value : Number(value)
  return (
    <div
      className={cn("flex flex-wrap items-center gap-1.5", className)}
      role="group"
      aria-label={`Quick weights in ${unit === "ml" ? "millilitres" : "grams"}`}
    >
      {presets.map((preset) => {
        const active = Number.isFinite(current) && current > 0 && round(current, 1) === preset
        return (
          <button
            key={preset}
            type="button"
            aria-pressed={active}
            aria-label={`Set to ${preset} ${unit === "ml" ? "millilitres" : "grams"}`}
            onClick={() => onChange(formatQuantity(preset))}
            className={cn(CHIP, active ? CHIP_ACTIVE : CHIP_IDLE)}
          >
            {formatQuantity(preset)}
            {unit}
          </button>
        )
      })}
    </div>
  )
}
