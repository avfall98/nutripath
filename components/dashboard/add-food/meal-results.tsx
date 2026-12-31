"use client"

import { ChevronRight, Loader2, Plus, Soup, UtensilsCrossed } from "lucide-react"
import type { MealDTO } from "@/lib/types"
import { mealTotals, ingredientNutrition } from "@/lib/meals"
import { MacroIcon } from "@/components/dashboard/macro-badges"
import { ProteinScoreBadges } from "@/components/dashboard/protein-score-badges"
import { CalorieDensityBadge } from "@/components/dashboard/calorie-density-badge"
import { cn } from "@/lib/utils"

const MEAL_ROW_GRID = "grid grid-cols-[28px_44px_1fr_100px_92px_52px_52px_72px_72px_32px] items-center gap-x-3"

type Props = {
  meals: MealDTO[]
  targetCalories?: number | null
  targetProtein?: number | null
  addingKey: string | null
  expandedMeal: number | null
  onToggleExpand: (mealId: number | null) => void
  onAdd: (meal: MealDTO) => void
}

export function MealResults({
  meals,
  targetCalories,
  targetProtein,
  addingKey,
  expandedMeal,
  onToggleExpand,
  onAdd,
}: Props) {
  function renderMealRow(meal: MealDTO) {
    const totals = mealTotals(meal.ingredients)
    const kcalPct = targetCalories ? Math.round((totals.kcal / targetCalories) * 100) : 0
    const proteinPct = targetProtein ? Math.round((totals.protein / targetProtein) * 100) : 0
    const expanded = expandedMeal === meal.id
    const gramLabel = `${totals.weightG}g`
    const isAdding = addingKey === `meal-${meal.id}`
    return (
      <li key={meal.id} className="flex flex-col">
        {/* Meal summary row */}
        <div className={cn(MEAL_ROW_GRID, "group rounded-[4px] px-2 py-2.5 hover:bg-white/[0.06]")}>
          <div className="flex justify-start">
            <button
              type="button"
              onClick={() => onToggleExpand(expanded ? null : meal.id)}
              aria-label={expanded ? `Collapse ${meal.name}` : `Expand ${meal.name}`}
              aria-expanded={expanded}
              className="flex size-6 items-center justify-center rounded-[4px] text-faint transition-colors hover:text-foreground"
            >
              <ChevronRight className={cn("size-4 transition-transform", expanded && "rotate-90")} />
            </button>
          </div>
          <span className="flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-[4px] bg-track">
            {meal.imageUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={meal.imageUrl || "/placeholder.svg"} alt="" className="size-full object-cover" />
            ) : (
              <Soup className="size-4 text-faint" />
            )}
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              {meal.favourite ? <Soup className="hidden" /> : null}
              <p className="max-w-full truncate text-[14px] font-semibold leading-tight">{meal.name}</p>
            </div>
            <p className="truncate text-[11.5px] text-faint">
              {totals.count} {totals.count === 1 ? "ingredient" : "ingredients"} · {gramLabel}
            </p>
          </div>
          <span className="flex items-center gap-1.5 text-[13px] font-bold tabular-nums">
            <MacroIcon macro="calories" />
            {totals.kcal}
            {targetCalories ? <span className="font-normal text-faint">({kcalPct}%)</span> : null}
          </span>
          <span className="flex items-center gap-1.5 text-[13px] font-bold tabular-nums">
            <MacroIcon macro="protein" />
            {totals.protein}
            {targetProtein ? <span className="font-normal text-faint">({proteinPct}%)</span> : null}
          </span>
          <span className="flex items-center gap-1.5 text-[13px] font-bold tabular-nums">
            <MacroIcon macro="carbs" />
            {totals.carbs != null ? totals.carbs : "—"}
          </span>
          <span className="flex items-center gap-1.5 text-[13px] font-bold tabular-nums">
            <MacroIcon macro="fat" />
            {totals.fat != null ? totals.fat : "—"}
          </span>
          <div className="flex items-center justify-end">
            <CalorieDensityBadge kcal={totals.kcal} servingSize={`${totals.weightG}g`} />
          </div>
          <div className="flex items-center justify-end">
            <ProteinScoreBadges proteinG={totals.protein} kcal={totals.kcal} />
          </div>
          <div className="flex justify-end">
            <button
              type="button"
              disabled={isAdding}
              onClick={() => onAdd(meal)}
              aria-label={`Add ${meal.name}`}
              className="flex size-7 shrink-0 items-center justify-center rounded-full border border-white/15 text-muted-foreground transition-colors hover:border-primary hover:text-primary disabled:cursor-default"
            >
              {isAdding ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}
            </button>
          </div>
        </div>

        {/* Expanded ingredient breakdown */}
        {expanded ? (
          <ul className="mb-1 ml-2 flex flex-col rounded-[6px] bg-white/[0.03] py-1">
            {meal.ingredients.map((ing) => {
              const n = ingredientNutrition(ing)
              const servingLabel =
                ing.mode === "weight" ? `${ing.amount}${ing.servingSize?.match(/(ml|g)/i)?.[0] ?? "g"}` : `${ing.amount} serving${ing.amount === 1 ? "" : "s"}`
              return (
                <li key={ing.id} className={cn(MEAL_ROW_GRID, "px-2 py-1.5")}>
                  <span />
                  <span className="flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-[4px] bg-track">
                    {ing.imageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={ing.imageUrl || "/placeholder.svg"} alt="" className="size-full object-cover" />
                    ) : (
                      <UtensilsCrossed className="size-3.5 text-faint" />
                    )}
                  </span>
                  <div className="min-w-0">
                    <p className="max-w-full truncate text-[13px] font-medium leading-tight">{ing.name}</p>
                    <p className="truncate text-[11px] text-faint">{servingLabel}</p>
                  </div>
                  <span className="flex items-center gap-1.5 text-[12.5px] tabular-nums text-muted-foreground">
                    <MacroIcon macro="calories" />
                    {Math.round(n.kcal)}
                  </span>
                  <span className="flex items-center gap-1.5 text-[12.5px] tabular-nums text-muted-foreground">
                    <MacroIcon macro="protein" />
                    {Math.round(n.protein)}
                  </span>
                  <span className="flex items-center gap-1.5 text-[12.5px] tabular-nums text-muted-foreground">
                    <MacroIcon macro="carbs" />
                    {ing.carbs != null ? Math.round(n.carbs) : "—"}
                  </span>
                  <span className="flex items-center gap-1.5 text-[12.5px] tabular-nums text-muted-foreground">
                    <MacroIcon macro="fat" />
                    {ing.fat != null ? Math.round(n.fat) : "—"}
                  </span>
                  <div className="flex items-center justify-end">
                    <CalorieDensityBadge kcal={Math.round(n.kcal)} servingSize={servingLabel} />
                  </div>
                  <div className="flex items-center justify-end">
                    <ProteinScoreBadges proteinG={n.protein} kcal={n.kcal} />
                  </div>
                  <span />
                </li>
              )
            })}
          </ul>
        ) : null}
      </li>
    )
  }

  return (
    <>
      <div className="hidden flex-col md:flex">
        <div
          className={cn(
            MEAL_ROW_GRID,
            "border-b border-white/10 px-2 pb-2 text-[10.5px] font-bold uppercase tracking-[.08em] text-faint",
          )}
        >
          <span />
          <span />
          <span>Meal</span>
          <span>Kcal</span>
          <span>Protein</span>
          <span>Carbs</span>
          <span>Fat</span>
          <span className="text-right">Kcal score</span>
          <span className="text-right">P score</span>
          <span />
        </div>
        <ul className="mt-1 flex flex-col">{meals.map((meal) => renderMealRow(meal))}</ul>
      </div>
      {/* Mobile: simplified cards */}
      <ul className="flex flex-col md:hidden">
        {meals.map((meal) => {
          const totals = mealTotals(meal.ingredients)
          const isAdding = addingKey === `meal-${meal.id}`
          return (
            <li
              key={meal.id}
              className="flex items-center gap-3 border-t border-border py-3 first:border-t-0 first:pt-0"
            >
              <span className="flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-[4px] bg-track">
                {meal.imageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={meal.imageUrl || "/placeholder.svg"} alt="" className="size-full object-cover" />
                ) : (
                  <Soup className="size-4 text-faint" />
                )}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13.5px] font-semibold leading-tight">{meal.name}</p>
                <p className="truncate text-[11.5px] text-faint">
                  {totals.count} {totals.count === 1 ? "ingredient" : "ingredients"} · {totals.kcal} kcal ·{" "}
                  {totals.protein}g P
                </p>
              </div>
              <button
                type="button"
                disabled={isAdding}
                onClick={() => onAdd(meal)}
                aria-label={`Add ${meal.name}`}
                className="flex size-8 shrink-0 items-center justify-center rounded-full border border-white/15 text-muted-foreground transition-colors hover:border-primary hover:text-primary disabled:cursor-default"
              >
                {isAdding ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}
              </button>
            </li>
          )
        })}
      </ul>
      <p className="mt-3 pb-1 text-center text-[11.5px] text-faint">
        Showing {meals.length} {meals.length === 1 ? "meal" : "meals"}
      </p>
    </>
  )
}
