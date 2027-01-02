"use client"

import { useState, useTransition } from "react"
import { toast } from "sonner"
import { ChevronDown, Loader2 } from "lucide-react"
import { updateEntryQuantity } from "@/app/actions/entries"
import { isStaleServerActionError, reloadForStaleAction } from "@/lib/stale-action"
import type { EntryDTO } from "@/lib/types"
import { parseServingWeight } from "@/lib/nutrition"
import {
  formatQuantity,
  formatServings,
  scaledServingLabel,
  servingUnit,
  servingsFromWeight,
  weightFromServings,
} from "@/lib/portions"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { ServingsStepper } from "@/components/dashboard/servings-stepper"
import { ServingPresets, WeightPresets } from "@/components/dashboard/portion-inputs"
import { cn } from "@/lib/utils"

const KJ_PER_KCAL = 4.184

/**
 * Inline portion editor for a logged entry. Tapping the serving count under a
 * food opens a popover to nudge servings, jump to a preset, or switch to weight
 * (g/ml) without going through the full edit dialog.
 */
export function EntryPortionPopover({
  entry,
  servingSize,
  onSaved,
}: {
  entry: EntryDTO
  servingSize: string | null
  onSaved: () => void
}) {
  const [open, setOpen] = useState(false)
  const [pending, startTransition] = useTransition()
  const [mode, setMode] = useState<"servings" | "weight">("servings")
  const [servings, setServings] = useState(() => formatQuantity(entry.quantity))
  const [weight, setWeight] = useState("")

  const canUseWeight = parseServingWeight(servingSize) != null
  const unit = servingUnit(servingSize)

  function resetToEntry() {
    setMode("servings")
    setServings(formatQuantity(entry.quantity))
    const currentWeight = weightFromServings(entry.quantity, servingSize)
    setWeight(currentWeight != null ? formatQuantity(currentWeight) : "")
  }

  function handleOpenChange(next: boolean) {
    if (next) resetToEntry()
    setOpen(next)
  }

  function switchMode(next: "servings" | "weight") {
    if (next === mode) return
    if (next === "weight") {
      const converted = weightFromServings(Number(servings), servingSize)
      setWeight(converted != null ? formatQuantity(converted) : "")
    } else {
      const converted = servingsFromWeight(Number(weight), servingSize)
      if (converted != null) setServings(formatQuantity(converted))
    }
    setMode(next)
  }

  const parsedServings =
    mode === "servings" ? (servings.trim() === "" ? null : Number(servings)) : servingsFromWeight(Number(weight), servingSize)
  const valid = parsedServings != null && Number.isFinite(parsedServings) && parsedServings > 0
  const nextServings = valid ? parsedServings : entry.quantity
  const changed = valid && Math.abs(nextServings - entry.quantity) > 0.001
  const previewKcal = Math.round((entry.calories * nextServings) / KJ_PER_KCAL)
  const previewProtein = Math.round(entry.protein * nextServings)
  const previewWeight = scaledServingLabel(nextServings, servingSize)
  const entryIsOneServing = Math.abs(entry.quantity - 1) < 0.001
  const entryServingWord = entryIsOneServing ? "serving" : "servings"
  const servingWord = Math.abs(nextServings - 1) < 0.001 ? "serving" : "servings"

  function save() {
    if (!changed || pending) return
    const quantity = Math.round(nextServings * 1000) / 1000
    startTransition(async () => {
      try {
        await updateEntryQuantity(entry.id, quantity)
        toast.success(`Portion updated to ${formatServings(quantity)} ${servingWord}.`)
        setOpen(false)
        onSaved()
      } catch (err) {
        if (isStaleServerActionError(err) && reloadForStaleAction()) return
        toast.error("Could not update portion.")
      }
    })
  }

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger
        aria-label={`Adjust portion for ${entry.name}`}
        className="inline-flex items-center gap-1 rounded-sm underline decoration-dotted underline-offset-2 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
      >
        {formatServings(entry.quantity)} {entryServingWord}
        <ChevronDown className="size-3" aria-hidden="true" />
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 max-w-[calc(100vw-2rem)] gap-3 p-3">
        <div className="flex items-baseline justify-between gap-2">
          <p className="truncate text-sm font-semibold">{entry.name}</p>
          {servingSize ? (
            <span className="shrink-0 text-[11.5px] text-faint">1 serving · {servingSize}</span>
          ) : null}
        </div>

        {canUseWeight ? (
          <div className="flex items-center rounded-full bg-inset p-1 text-[12px] font-bold">
            {(["servings", "weight"] as const).map((m) => (
              <button
                key={m}
                type="button"
                aria-pressed={mode === m}
                aria-label={
                  m === "servings"
                    ? "Enter portion in servings"
                    : `Enter portion in ${unit === "ml" ? "millilitres" : "grams"}`
                }
                onClick={() => switchMode(m)}
                className={cn(
                  "flex-1 rounded-full px-3 py-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
                  mode === m ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {m === "servings" ? "Servings" : unit}
              </button>
            ))}
          </div>
        ) : null}

        {mode === "servings" ? (
          <div className="flex flex-wrap items-center gap-2">
            <ServingsStepper value={servings} onChange={setServings} step={0.5} />
            <ServingPresets value={servings} onChange={setServings} />
          </div>
        ) : (
          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-2">
              <Input
                type="number"
                inputMode="decimal"
                min={0}
                step="any"
                aria-label={`Weight in ${unit === "ml" ? "millilitres" : "grams"}`}
                value={weight}
                onChange={(e) => setWeight(e.target.value)}
                className="h-11 w-24 rounded-full text-center"
                placeholder={unit}
              />
              <span className="text-sm font-semibold text-muted-foreground">{unit}</span>
            </div>
            <WeightPresets servingSize={servingSize} value={weight} onChange={setWeight} />
          </div>
        )}

        <div className="rounded-lg bg-inset px-3 py-2 text-xs">
          <p className="text-foreground">
            <span className="font-bold tabular-nums">{previewKcal} kcal</span>
            {" · "}
            <span className="font-bold tabular-nums">{previewProtein} g protein</span>
            {previewWeight ? <span className="text-faint"> · {previewWeight}</span> : null}
          </p>
          <p className="mt-0.5 text-[11px] text-faint">
            Currently {Math.round(entry.calories / KJ_PER_KCAL)} kcal · {formatServings(entry.quantity)}{" "}
            {entryServingWord}
          </p>
        </div>

        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="rounded-full px-3 py-2 text-xs font-semibold text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
          >
            Cancel
          </button>
          <Button
            type="button"
            size="sm"
            onClick={save}
            disabled={!changed || pending}
            className="rounded-full px-4 text-primary-foreground"
          >
            {pending ? <Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> : null}
            Save portion
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  )
}
