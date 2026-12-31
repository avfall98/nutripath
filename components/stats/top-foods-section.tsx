"use client"

import dynamic from "next/dynamic"
import { Card } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { cn } from "@/lib/utils"
import { MacroBadges, MacroIcon } from "@/components/dashboard/macro-badges"
import type { DayTotals, FoodTotals } from "@/components/stats/types"

// Recharts is heavy and this chart sits below the fold — load it on demand.
const TopFoodsDonutChart = dynamic(
  () => import("@/components/stats/top-foods-donut-chart").then((m) => m.TopFoodsDonutChart),
  { ssr: false, loading: () => <Skeleton className="h-[180px] w-full rounded-xl sm:w-[180px]" /> },
)

const FOOD_ROW_GRID = "grid grid-cols-[60px_1fr_80px_90px_120px_112px_60px_60px] items-center gap-x-3"

type Props = {
  foods: FoodTotals[]
  totals: DayTotals
  activeKey: string | null
  onActiveChange: (key: string | null) => void
  onOpenFoodEdit: (foodId: number | null) => void
}

export function TopFoodsSection({ foods, totals, activeKey, onActiveChange, onOpenFoodEdit }: Props) {
  if (foods.length === 0) return null

  return (
    <div className="flex flex-col gap-3">
      <h2 className="text-[11px] font-bold uppercase tracking-[.08em] text-faint">Most common foods</h2>

      <TopFoodsDonutChart
        foods={foods}
        totalKcal={totals.kcal}
        totalProtein={totals.protein}
        activeKey={activeKey}
        onActiveChange={onActiveChange}
      />

      {/* Desktop table */}
      <div className="hidden flex-col md:flex">
        <div
          className={cn(
            FOOD_ROW_GRID,
            "border-b border-white/10 px-2 pb-2 text-[10.5px] font-bold uppercase tracking-[.08em] text-faint",
          )}
        >
          <span className="text-right">Times</span>
          <span>Food</span>
          <span>Servings</span>
          <span>Amount</span>
          <span>Kcal</span>
          <span>Protein</span>
          <span>Carbs</span>
          <span>Fat</span>
        </div>
        <ul className="mt-1 flex flex-col">
          {foods.map((f) => {
            const kcalPct = totals.kcal > 0 ? Math.round((f.kcal / totals.kcal) * 100) : null
            const proteinPct = totals.protein > 0 ? Math.round((f.protein / totals.protein) * 100) : null
            const unit = f.servingUnit ?? "g"
            return (
              <li
                key={f.key}
                onMouseEnter={() => onActiveChange(f.key)}
                onMouseLeave={() => onActiveChange(null)}
                className={cn(
                  FOOD_ROW_GRID,
                  "rounded-[4px] px-2 py-3 transition-colors hover:bg-white/[0.08]",
                  activeKey === f.key && "bg-white/[0.08]",
                )}
              >
                <span className="text-right text-[13px] font-bold tabular-nums">
                  {f.count}
                  <span className="font-normal text-faint"> ×</span>
                </span>
                {f.foodId ? (
                  <button
                    type="button"
                    onClick={() => onOpenFoodEdit(f.foodId)}
                    className="min-w-0 truncate text-left text-sm font-bold hover:underline"
                  >
                    {f.name}
                  </button>
                ) : (
                  <span className="min-w-0 truncate text-sm font-bold">{f.name}</span>
                )}
                <span className="text-[13px] font-bold tabular-nums text-muted-foreground">
                  {f.servings > 0 ? Math.round(f.servings * 10) / 10 : "—"}
                </span>
                <span className="text-[13px] font-bold tabular-nums text-muted-foreground">
                  {f.weightG > 0 ? `${Math.round(f.weightG).toLocaleString()}${unit}` : "—"}
                </span>
                <span className="flex items-center gap-1.5 text-[13px] font-bold tabular-nums">
                  <MacroIcon macro="calories" />
                  {Math.round(f.kcal).toLocaleString()}
                  {kcalPct != null ? <span className="font-normal text-faint">({kcalPct}%)</span> : null}
                </span>
                <span className="flex items-center gap-1.5 text-[13px] font-bold tabular-nums">
                  <MacroIcon macro="protein" />
                  {Math.round(f.protein)}
                  {proteinPct != null ? <span className="font-normal text-faint">({proteinPct}%)</span> : null}
                </span>
                <span className="flex items-center gap-1.5 text-[13px] font-bold tabular-nums">
                  <MacroIcon macro="carbs" />
                  {Math.round(f.carbs)}
                </span>
                <span className="flex items-center gap-1.5 text-[13px] font-bold tabular-nums">
                  <MacroIcon macro="fat" />
                  {Math.round(f.fat)}
                </span>
              </li>
            )
          })}
        </ul>
      </div>

      {/* Mobile stacked list */}
      <Card className="gap-0 border-0 bg-transparent p-0 md:border md:bg-card md:hidden">
        <ul className="flex flex-col">
          {foods.map((f) => {
            const kcalPct = totals.kcal > 0 ? Math.round((f.kcal / totals.kcal) * 100) : null
            const proteinPct = totals.protein > 0 ? Math.round((f.protein / totals.protein) * 100) : null
            return (
              <li key={f.key} className="border-t border-border/60 px-5 py-4 first:border-t-0">
                <div className="flex items-center gap-2">
                  {f.foodId ? (
                    <button
                      type="button"
                      onClick={() => onOpenFoodEdit(f.foodId)}
                      className="min-w-0 truncate text-left font-bold hover:underline"
                    >
                      {f.name}
                    </button>
                  ) : (
                    <span className="min-w-0 truncate font-bold">{f.name}</span>
                  )}
                  <span className="ml-auto shrink-0 text-xs font-semibold tabular-nums text-faint">
                    {f.count}×{f.weightG > 0 ? ` · ${Math.round(f.weightG).toLocaleString()}${f.servingUnit ?? "g"}` : ""}
                  </span>
                </div>
                <div className="mt-1.5">
                  <MacroBadges
                    kcal={Math.round(f.kcal)}
                    kcalPct={kcalPct}
                    protein={f.protein}
                    proteinPct={proteinPct}
                    carbs={f.carbs}
                    fat={f.fat}
                  />
                </div>
              </li>
            )
          })}
        </ul>
      </Card>
    </div>
  )
}
