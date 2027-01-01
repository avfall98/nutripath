import type { EntryDTO } from "@/lib/types"

export type ChartType = "bar" | "line"

export type ChartDay = {
  date: Date
  key: string
  kcal: number
  protein: number
  carbs: number
  fat: number
  weightG: number
  entries: number
  skipped: boolean
}

export type { DayTotals } from "@/lib/rolling-average"

export type StatCard = {
  label: string
  color: string
  value: string
  unit: string
  caption: string
  ofTarget: number | null
}

export type FoodTotals = {
  key: string
  name: string
  foodId: number | null
  count: number
  servings: number
  amounts: { g: number; ml: number; entriesWithAmount: number }
  kcal: number
  protein: number
  carbs: number
  fat: number
  entries: EntryDTO[]
}
