import { addDays, format, startOfDay, startOfWeek } from "date-fns"
import type { EntryDTO } from "@/lib/types"

const KJ_PER_KCAL = 4.184

/** Atwater factors used to estimate the calorie share of each macro. */
export const KCAL_PER_GRAM = { protein: 4, carbs: 4, fat: 9 } as const

export type DayTotals = { kcal: number; protein: number; carbs: number; fat: number }

export const WEEKLY_TREND_WEEKS = 8

function dayKey(day: Date) {
  return format(day, "yyyy-MM-dd")
}

function startOfLocalDay(key: string) {
  return startOfDay(new Date(`${key}T00:00:00`))
}

/** First day (Monday) of the weekly-trends window ending in the week containing endKey. */
export function weeklyTrendStartKey(endKey: string, weeks = WEEKLY_TREND_WEEKS): string {
  const end = startOfLocalDay(endKey)
  return dayKey(addDays(startOfWeek(end, { weekStartsOn: 1 }), -7 * (weeks - 1)))
}

export type MacroKey = keyof typeof KCAL_PER_GRAM

export type MacroSlice = {
  key: MacroKey
  label: string
  grams: number
  kcal: number
  /** Whole-number percentage of macro-derived calories; slices always add up to 100. */
  pct: number
}

export type MacroBreakdown = {
  slices: MacroSlice[]
  /** Calories per day accounted for by protein, carbs and fat. */
  macroKcal: number
}

const MACRO_LABELS: Record<MacroKey, string> = { protein: "Protein", carbs: "Carbs", fat: "Fat" }

/** Rounds percentages to whole numbers that sum to 100 (largest-remainder method). */
function wholePercentages(values: number[]): number[] {
  const total = values.reduce((sum, v) => sum + v, 0)
  if (total <= 0) return values.map(() => 0)
  const raw = values.map((v) => (v / total) * 100)
  const floors = raw.map((v) => Math.floor(v))
  let remaining = 100 - floors.reduce((sum, v) => sum + v, 0)
  const byRemainder = raw
    .map((v, i) => ({ i, remainder: v - Math.floor(v) }))
    .sort((a, b) => b.remainder - a.remainder)
  for (const { i } of byRemainder) {
    if (remaining <= 0) break
    floors[i] += 1
    remaining -= 1
  }
  return floors
}

/** Splits an average day's grams into a calorie-share breakdown for protein, carbs and fat. */
export function computeMacroBreakdown(avg: DayTotals): MacroBreakdown {
  const keys: MacroKey[] = ["protein", "carbs", "fat"]
  const grams = keys.map((key) => Math.max(0, avg[key]))
  const kcals = keys.map((key, i) => grams[i] * KCAL_PER_GRAM[key])
  const pcts = wholePercentages(kcals)
  const slices = keys.map((key, i) => ({
    key,
    label: MACRO_LABELS[key],
    grams: grams[i],
    kcal: kcals[i],
    pct: pcts[i],
  }))
  return { slices, macroKcal: kcals.reduce((sum, v) => sum + v, 0) }
}

export type WeeklyTrendPoint = {
  weekStartKey: string
  /** Short x-axis label, e.g. "24 Nov". */
  label: string
  /** Full week span for tooltips, e.g. "Nov 24 – Nov 30". */
  rangeLabel: string
  daysLogged: number
  /** Per-logged-day averages, or null when nothing was logged that week. */
  kcal: number | null
  protein: number | null
  carbs: number | null
  fat: number | null
  /** True when the week includes today or extends past the selected range end. */
  partial: boolean
}

/**
 * Buckets logged days into calendar weeks (Mon–Sun) ending with the week that
 * contains endKey. Days that are skipped, still "today", in the future, or
 * outside the range are never counted; each week averages over its own logged days.
 */
export function computeWeeklyTrends(
  entries: EntryDTO[],
  skipped: Set<string>,
  endKey: string,
  todayKey: string,
  weeks = WEEKLY_TREND_WEEKS,
): WeeklyTrendPoint[] {
  const cutoffKey = endKey < todayKey ? endKey : todayKey

  const byDay = new Map<string, DayTotals>()
  for (const e of entries) {
    if (e.entryDate >= cutoffKey || e.entryDate > endKey || skipped.has(e.entryDate)) continue
    const q = e.quantity || 1
    const day = byDay.get(e.entryDate) ?? { kcal: 0, protein: 0, carbs: 0, fat: 0 }
    day.kcal += (e.calories / KJ_PER_KCAL) * q
    day.protein += e.protein * q
    day.carbs += (e.carbs ?? 0) * q
    day.fat += (e.fat ?? 0) * q
    byDay.set(e.entryDate, day)
  }

  const lastWeekStart = startOfWeek(startOfLocalDay(endKey), { weekStartsOn: 1 })
  const points: WeeklyTrendPoint[] = []

  for (let offset = weeks - 1; offset >= 0; offset--) {
    const weekStart = addDays(lastWeekStart, -7 * offset)
    const weekEnd = addDays(weekStart, 6)
    const sums: DayTotals = { kcal: 0, protein: 0, carbs: 0, fat: 0 }
    let daysLogged = 0

    for (let d = 0; d < 7; d++) {
      const key = dayKey(addDays(weekStart, d))
      if (key >= cutoffKey || key > endKey || skipped.has(key)) continue
      const day = byDay.get(key)
      if (!day) continue
      daysLogged += 1
      sums.kcal += day.kcal
      sums.protein += day.protein
      sums.carbs += day.carbs
      sums.fat += day.fat
    }

    const weekEndKey = dayKey(weekEnd)
    points.push({
      weekStartKey: dayKey(weekStart),
      label: format(weekStart, "d MMM"),
      rangeLabel: `${format(weekStart, "MMM d")} – ${format(weekEnd, "MMM d")}`,
      daysLogged,
      kcal: daysLogged ? sums.kcal / daysLogged : null,
      protein: daysLogged ? sums.protein / daysLogged : null,
      carbs: daysLogged ? sums.carbs / daysLogged : null,
      fat: daysLogged ? sums.fat / daysLogged : null,
      partial: weekEndKey >= cutoffKey,
    })
  }

  return points
}
