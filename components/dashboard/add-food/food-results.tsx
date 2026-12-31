"use client"

import { Loader2, Plus, UtensilsCrossed } from "lucide-react"
import type { FoodSummaryDTO } from "@/lib/types"
import { MacroBadges, MacroIcon } from "@/components/dashboard/macro-badges"
import { ProteinScoreBadges } from "@/components/dashboard/protein-score-badges"
import { CalorieDensityBadge } from "@/components/dashboard/calorie-density-badge"
import { cn } from "@/lib/utils"

const KJ_PER_KCAL = 4.184
const ROW_GRID = "grid grid-cols-[28px_44px_1fr_100px_92px_52px_52px_72px_72px] items-center gap-x-3"

type Props = {
  list: FoodSummaryDTO[]
  targetCalories?: number | null
  targetProtein?: number | null
  addingKey: string | null
  onAdd: (food: FoodSummaryDTO) => void
  onOpenDetails: (foodId: number) => void
  showNutrition: boolean
  onShowNutritionChange: (value: boolean) => void
}

export function FoodResults({
  list,
  targetCalories,
  targetProtein,
  addingKey,
  onAdd,
  onOpenDetails,
  showNutrition,
  onShowNutritionChange,
}: Props) {
  return (
    <>
      {/* Desktop table */}
      <div className="hidden flex-col md:flex">
        <div
          className={cn(
            ROW_GRID,
            "border-b border-white/10 px-2 pb-2 text-[10.5px] font-bold uppercase tracking-[.08em] text-faint",
          )}
        >
          <span className="text-right"></span>
          <span />
          <span>Food</span>
          <span>Kcal</span>
          <span>Protein</span>
          <span>Carbs</span>
          <span>Fat</span>
          <span className="text-right">Kcal score</span>
          <span className="text-right">P score</span>
        </div>
        <ul className="mt-1 flex flex-col">
          {list.map((food) => {
            const caloriesKcal = Math.round(food.calories / KJ_PER_KCAL)
            const caloriesPct = targetCalories ? Math.round((caloriesKcal / targetCalories) * 100) : 0
            const proteinPct = targetProtein ? Math.round((food.protein / targetProtein) * 100) : 0
            const isAdding = addingKey === `food-${food.id}`
            return (
              <li key={food.id} className={cn(ROW_GRID, "group rounded-[4px] px-2 py-2.5 hover:bg-white/[0.08]")}>
                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={isAdding}
                    onClick={() => onAdd(food)}
                    aria-label={`Add ${food.name}`}
                    className="flex size-7 shrink-0 items-center justify-center rounded-full border border-white/15 text-muted-foreground transition-colors hover:border-primary hover:text-primary disabled:cursor-default"
                  >
                    {isAdding ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenDetails(food.id)}
                  aria-label={`View details for ${food.name}`}
                  className="size-11 shrink-0 overflow-hidden rounded-[4px] bg-track transition-opacity hover:opacity-80"
                >
                  {food.imageUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={food.imageUrl || "/placeholder.svg"} alt="" className="size-full object-cover" />
                  ) : (
                    <span className="flex size-full items-center justify-center text-faint">
                      <UtensilsCrossed className="size-4" />
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => onOpenDetails(food.id)}
                  className="min-w-0 text-left transition-opacity hover:opacity-80"
                >
                  <p className="max-w-full truncate text-[14px] font-semibold leading-tight">{food.name}</p>
                  {(food.brand || food.servingSize || food.servingsPack || food.packSize) && (
                    <p className="truncate text-[11.5px] text-faint">
                      {food.servingsPack && food.servingSize && food.packSize
                        ? `${food.servingsPack} x ${food.servingSize} servings / ${food.packSize}`
                        : food.brand && food.servingSize
                        ? `${food.brand} · ${food.servingSize}`
                        : food.brand || food.servingSize || ""}
                    </p>
                  )}
                </button>
                <span className="flex items-center gap-1.5 text-[13px] font-bold tabular-nums">
                  <MacroIcon macro="calories" />
                  {caloriesKcal}
                  {targetCalories ? <span className="font-normal text-faint">({caloriesPct}%)</span> : null}
                </span>
                <span className="flex items-center gap-1.5 text-[13px] font-bold tabular-nums">
                  <MacroIcon macro="protein" />
                  {Math.round(food.protein)}
                  {targetProtein ? <span className="font-normal text-faint">({proteinPct}%)</span> : null}
                </span>
                <span className="flex items-center gap-1.5 text-[13px] font-bold tabular-nums">
                  <MacroIcon macro="carbs" />
                  {food.carbs != null ? Math.round(food.carbs) : "—"}
                </span>
                <span className="flex items-center gap-1.5 text-[13px] font-bold tabular-nums">
                  <MacroIcon macro="fat" />
                  {food.fat != null ? Math.round(food.fat) : "—"}
                </span>
                <div className="flex items-center justify-end">
                  <CalorieDensityBadge kcal={caloriesKcal} servingSize={food.servingSize} />
                </div>
                <div className="flex items-center justify-end">
                  <ProteinScoreBadges proteinG={food.protein} kcal={caloriesKcal} />
                </div>
              </li>
            )
          })}
        </ul>
        <p className="mt-3 pb-1 text-center text-[11.5px] text-faint">
          Showing {list.length} {list.length === 1 ? "food" : "foods"}
        </p>
      </div>

      {/* Mobile stacked cards */}
      <div className="flex flex-col md:hidden gap-2">
        {/* Nutrition toggle - mobile only */}
        <div className="flex items-center gap-2 px-2 py-1">
          <label htmlFor="show-nutrition" className="text-sm font-medium text-foreground cursor-pointer">
            Show nutrition details
          </label>
          <input
            id="show-nutrition"
            type="checkbox"
            checked={showNutrition}
            onChange={(e) => onShowNutritionChange(e.target.checked)}
            className="w-4 h-4 rounded cursor-pointer"
          />
        </div>
        <ul className="flex flex-col">
          {list.map((food) => {
            const caloriesKcal = Math.round(food.calories / KJ_PER_KCAL)
            const caloriesPct = targetCalories ? Math.round((caloriesKcal / targetCalories) * 100) : 0
            const proteinPct = targetProtein ? Math.round((food.protein / targetProtein) * 100) : 0
            const isAdding = addingKey === `food-${food.id}`
            return (
              <li key={food.id} className="flex flex-col gap-2 border-t border-border py-4 first:border-t-0 first:pt-0">
                {/* Row 1: Thumbnail + Name/Details + Add button */}
                <div className="flex items-start gap-3 pr-2">
                  <button
                    type="button"
                    onClick={() => onOpenDetails(food.id)}
                    aria-label={`View details for ${food.name}`}
                    className="size-12 shrink-0 overflow-hidden rounded-[4px] bg-track transition-opacity hover:opacity-80"
                  >
                    {food.imageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={food.imageUrl || "/placeholder.svg"} alt="" className="size-full object-cover" />
                    ) : (
                      <span className="flex size-full items-center justify-center text-faint">
                        <UtensilsCrossed className="size-5" />
                      </span>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenDetails(food.id)}
                    className="min-w-0 flex-1 text-left transition-opacity hover:opacity-80"
                  >
                    <p className="text-[13.5px] font-semibold leading-tight text-pretty">
                      {food.name}
                      {(food.brand || food.servingSize || food.servingsPack || food.packSize) && (
                        <span className="block md:ml-2 md:inline text-[11.5px] font-normal text-faint">
                          {food.servingsPack && food.servingSize && food.packSize
                            ? `${food.servingsPack} x ${food.servingSize} servings / ${food.packSize}`
                            : food.brand && food.servingSize
                            ? `${food.brand} · ${food.servingSize}`
                            : food.brand || food.servingSize || ""}
                        </span>
                      )}
                    </p>
                  </button>
                  <button
                    type="button"
                    disabled={isAdding}
                    onClick={() => onAdd(food)}
                    aria-label={`Add ${food.name}`}
                    className="flex size-7 shrink-0 items-center justify-center rounded-full border border-white/15 text-muted-foreground transition-colors hover:border-primary hover:text-primary disabled:cursor-default"
                  >
                    {isAdding ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}
                  </button>
                </div>

                {/* Row 2: Macro badges - conditional */}
                {showNutrition && (
                  <MacroBadges
                    kcal={caloriesKcal}
                    kcalPct={targetCalories ? caloriesPct : null}
                    protein={food.protein}
                    proteinPct={targetProtein ? proteinPct : null}
                    carbs={food.carbs}
                    fat={food.fat}
                  />
                )}

                {/* Row 3: Score badges - conditional */}
                {showNutrition && (
                  <div className="flex shrink-0 items-center gap-1.5">
                    <ProteinScoreBadges proteinG={food.protein} kcal={caloriesKcal} />
                    <CalorieDensityBadge kcal={caloriesKcal} servingSize={food.servingSize} />
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      </div>
    </>
  )
}
