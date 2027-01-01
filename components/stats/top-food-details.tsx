"use client"

import { useState } from "react"
import Link from "next/link"
import { format, parseISO } from "date-fns"
import { ArrowUpRight, Pencil } from "lucide-react"
import { Button } from "@/components/ui/button"
import { formatFoodNumber, formatPeriodShare, type FoodMetric, type FoodMetricTotals } from "@/components/stats/top-foods-data"
import type { FoodTotals } from "@/components/stats/types"

const INITIAL_ENTRIES = 5

export function TopFoodDetails({ food, metric, totals, dayHref, onOpenFoodEdit }: {
  food: FoodTotals
  metric: FoodMetric
  totals: FoodMetricTotals
  dayHref: (date: Date) => string
  onOpenFoodEdit: (foodId: number) => Promise<void>
}) {
  const [visibleCount, setVisibleCount] = useState(INITIAL_ENTRIES)
  const [openingEditor, setOpeningEditor] = useState(false)
  const entries = [...food.entries].sort((a, b) => b.entryDate.localeCompare(a.entryDate) || b.id - a.id)
  const grams = food.amounts.g > 0 ? `${formatFoodNumber(food.amounts.g, true)} g` : null
  const millilitres = food.amounts.ml > 0 ? `${formatFoodNumber(food.amounts.ml, true)} ml` : null
  const amount = [grams, millilitres].filter(Boolean).join(" + ") || "—"
  const share = formatPeriodShare(food[metric], totals[metric])
  const stats = [
    { label: "Logs", value: formatFoodNumber(food.count) },
    { label: "Servings", value: formatFoodNumber(food.servings, true) },
    { label: food.amounts.entriesWithAmount === food.count ? "Amount" : "Known amount", value: amount },
    { label: "Calories", value: `${formatFoodNumber(food.kcal)} kcal` },
    { label: "Protein", value: `${formatFoodNumber(food.protein, true)} g` },
    { label: "Carbs", value: `${formatFoodNumber(food.carbs, true)} g` },
    { label: "Fat", value: `${formatFoodNumber(food.fat, true)} g` },
    { label: "Period share", value: share },
  ]

  async function editFood() {
    if (food.foodId == null || openingEditor) return
    setOpeningEditor(true)
    try {
      await onOpenFoodEdit(food.foodId)
    } finally {
      setOpeningEditor(false)
    }
  }

  return (
    <div className="bg-background/45 px-4 py-4 text-foreground sm:px-6">
      <div className="flex flex-col gap-4 rounded-lg border border-border bg-card p-4 text-card-foreground md:flex-row md:p-5">
        <div className="min-w-0 flex-1">
          <h3 className="font-semibold">Nutrition &amp; portions</h3>
          <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4 md:grid-cols-2 lg:grid-cols-4">
            {stats.map(({ label, value }) => (
              <div key={label}>
                <dt className="text-sm text-muted-foreground">{label}</dt>
                <dd className="font-semibold tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>
          {food.foodId != null ? (
            <Button type="button" variant="outline" className="mt-4" onClick={editFood} disabled={openingEditor}>
              <Pencil data-icon="inline-start" aria-hidden="true" />
              {openingEditor ? "Opening food…" : "Edit food"}
            </Button>
          ) : null}
        </div>
        <div className="min-w-0 border-t border-border pt-4 md:basis-2/5 md:border-t-0 md:border-l md:pt-0 md:pl-4">
          <h3 className="font-semibold">Diary entries</h3>
          <ul className="mt-2 divide-y divide-border">
            {entries.slice(0, visibleCount).map((entry) => {
              const date = parseISO(entry.entryDate)
              const servings = entry.quantity || 1
              return (
                <li key={entry.id}>
                  <Link href={dayHref(date)} prefetch={false} className="group/diary flex min-h-10 items-center justify-between gap-3 rounded-sm py-1.5 text-sm outline-none hover:text-accent-foreground focus-visible:ring-2 focus-visible:ring-ring">
                    <span className="min-w-0 break-words">
                      <span className="font-medium group-hover/diary:underline">{format(date, "EEE, MMM d")}</span>
                      {entry.mealGroupName ? <span className="text-muted-foreground"> · {entry.mealGroupName}</span> : null}
                    </span>
                    <span className="flex shrink-0 items-center gap-2 text-muted-foreground">
                      {formatFoodNumber(servings, true)} {servings === 1 ? "serving" : "servings"}
                      <ArrowUpRight className="size-4" aria-hidden="true" />
                    </span>
                  </Link>
                </li>
              )
            })}
          </ul>
          {entries.length > visibleCount ? (
            <Button className="mt-2" type="button" variant="outline" onClick={() => setVisibleCount(entries.length)}>
              Show {entries.length - visibleCount} more {entries.length - visibleCount === 1 ? "entry" : "entries"}
            </Button>
          ) : null}
        </div>
      </div>
    </div>
  )
}
