import type { FoodTotals } from "@/components/stats/types"
import type { EntryDTO } from "@/lib/types"

export type FoodMetric = "count" | "kcal" | "protein"
export type FoodMetricTotals = Pick<FoodTotals, FoodMetric>

export function aggregateRankedFoods(
  entries: EntryDTO[],
  skippedDays: ReadonlySet<string>,
  from: string,
  to: string,
) {
  const byFood = new Map<string, FoodTotals>()
  const totals: FoodMetricTotals = { count: 0, kcal: 0, protein: 0 }

  for (const entry of entries) {
    if (entry.entryDate < from || entry.entryDate > to || skippedDays.has(entry.entryDate)) continue

    const key = entry.foodId != null ? `food-${entry.foodId}` : `name-${entry.name.trim().toLowerCase()}`
    let food = byFood.get(key)
    if (!food) {
      food = {
        key, name: entry.name.trim(), foodId: entry.foodId,
        count: 0, servings: 0, amounts: { g: 0, ml: 0, entriesWithAmount: 0 },
        kcal: 0, protein: 0, carbs: 0, fat: 0, entries: [],
      }
      byFood.set(key, food)
    }

    const quantity = entry.quantity || 1
    const kcal = entry.calories * quantity / 4.184
    const protein = entry.protein * quantity
    if (entry.servingWeightG && entry.servingWeightG > 0) {
      food.amounts[entry.servingUnit ?? "g"] += entry.servingWeightG * quantity
      food.amounts.entriesWithAmount++
    }
    food.count++
    food.servings += quantity
    food.kcal += kcal
    food.protein += protein
    food.carbs += (entry.carbs ?? 0) * quantity
    food.fat += (entry.fat ?? 0) * quantity
    food.entries.push(entry)
    totals.count++
    totals.kcal += kcal
    totals.protein += protein
  }

  return { foods: Array.from(byFood.values()), totals }
}

export function rankFoods(foods: FoodTotals[], metric: FoodMetric, limit: number) {
  return [...foods].sort((a, b) =>
    b[metric] - a[metric] || b.count - a.count || b.kcal - a.kcal ||
    a.name.localeCompare(b.name) || a.key.localeCompare(b.key),
  ).slice(0, limit)
}

const wholeNumber = new Intl.NumberFormat("en", { maximumFractionDigits: 0 })
const portionNumber = new Intl.NumberFormat("en", { maximumFractionDigits: 1 })

export function formatFoodNumber(value: number, precise = false) {
  return (precise ? portionNumber : wholeNumber).format(value)
}

export function formatPeriodShare(value: number, total: number) {
  if (total <= 0) return "—"
  const percent = value / total * 100
  return percent > 0 && percent < 1 ? "<1%" : `${formatFoodNumber(percent)}%`
}
