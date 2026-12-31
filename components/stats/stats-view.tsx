"use client"

import dynamic from "next/dynamic"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { useMemo, useState } from "react"
import { eachDayOfInterval, format, isSameDay, parseISO } from "date-fns"
import type { EntryDTO, FoodDTO, ProfileDTO } from "@/lib/types"
import { fetchJson } from "@/lib/api-client"
import type { StatsData } from "@/lib/stats-query"
import type { DayTotals } from "@/lib/rolling-average"
import { FoodFormDialog } from "@/components/foods/food-form-dialog"
import { Card } from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { MacroBreakdown } from "@/components/stats/macro-breakdown"
import { StatsHeader } from "@/components/stats/stats-header"
import { StatsSummaryCards } from "@/components/stats/stats-summary-cards"
import { StatsChart } from "@/components/stats/stats-chart"
import { StatsDaysSection } from "@/components/stats/stats-days-section"
import { TopFoodsSection } from "@/components/stats/top-foods-section"
import type { ChartDay, ChartType, FoodTotals, StatCard } from "@/components/stats/types"
import { computeWeeklyTrends } from "@/lib/stats-insights"
import {
  DEFAULT_PRESET,
  PRESETS,
  formatRangeLabel,
  matchPreset,
  presetRange,
  rangeToParams,
  shiftRange,
  type DateRange,
} from "@/lib/stats-range"

// Recharts is heavy and this chart sits below the fold — load it on demand.
const WeeklyTrends = dynamic(
  () => import("@/components/stats/weekly-trends").then((m) => m.WeeklyTrends),
  { ssr: false, loading: () => <Skeleton className="h-64 w-full rounded-xl" /> },
)

const KJ_PER_KCAL = 4.184

export function StatsView({
  profile,
  range,
  data,
}: {
  profile: ProfileDTO | null
  range: DateRange
  data: StatsData
}) {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()

  const { entries, skippedKeys: skippedKeyList, chartStartKey, rolling, rollingCount, todayKey } = data
  const skippedKeys = useMemo(() => new Set(skippedKeyList), [skippedKeyList])
  // Render from the server-computed "today" so the first client render matches
  // the server HTML regardless of the browser's timezone.
  const today = useMemo(() => parseISO(todayKey), [todayKey])

  const rangeStartKey = format(range.from, "yyyy-MM-dd")
  const rangeEndKey = format(range.to, "yyyy-MM-dd")

  function goToRange(next: DateRange) {
    const params = new URLSearchParams(searchParams.toString())
    params.delete("d")
    params.delete("f")
    params.delete("t")
    const rangeParams = rangeToParams(next, today)
    if (rangeParams) {
      params.set("f", rangeParams.f)
      params.set("t", rangeParams.t)
    }
    const query = params.toString()
    router.push(query ? `${pathname}?${query}` : pathname, { scroll: false })
  }

  function dayHref(date: Date) {
    return isSameDay(date, today) ? "/" : `/?d=${format(date, "ddMMyyyy")}`
  }

  const [editFood, setEditFood] = useState<FoodDTO | null>(null)
  const [editFoodOpen, setEditFoodOpen] = useState(false)
  const [activeFoodKey, setActiveFoodKey] = useState<string | null>(null)
  const [chartType, setChartType] = useState<ChartType>("bar")

  async function openFoodEdit(foodId: number | null) {
    if (!foodId) return
    try {
      const food = await fetchJson<FoodDTO>(`/api/foods/${foodId}`)
      setEditFood(food)
      setEditFoodOpen(true)
    } catch {
      // The food may have been deleted since the stats were loaded.
    }
  }

  const days = useMemo(
    () => eachDayOfInterval({ start: new Date(`${rangeStartKey}T00:00:00`), end: new Date(`${rangeEndKey}T00:00:00`) }),
    [rangeStartKey, rangeEndKey],
  )

  // The chart reaches further back than the selected range so skipped days (and, for "last N days"
  // presets, the in-progress current day) don't reduce the number of complete days shown.
  const chartDays = useMemo(() => {
    const start = chartStartKey && chartStartKey < rangeStartKey ? chartStartKey : rangeStartKey
    return eachDayOfInterval({ start: new Date(`${start}T00:00:00`), end: new Date(`${rangeEndKey}T00:00:00`) })
  }, [chartStartKey, rangeStartKey, rangeEndKey])

  // Group entries by day once instead of filtering the whole list for every chart day.
  const entriesByDay = useMemo(() => {
    const map = new Map<string, EntryDTO[]>()
    for (const e of entries) {
      const list = map.get(e.entryDate)
      if (list) list.push(e)
      else map.set(e.entryDate, [e])
    }
    return map
  }, [entries])

  const chartByDay = useMemo<ChartDay[]>(() => {
    return chartDays.map((date) => {
      const key = format(date, "yyyy-MM-dd")
      const dayEntries = entriesByDay.get(key) ?? []
      let kcal = 0
      let protein = 0
      let carbs = 0
      let fat = 0
      let weightG = 0
      for (const e of dayEntries) {
        const q = e.quantity || 1
        kcal += (e.calories / KJ_PER_KCAL) * q
        protein += e.protein * q
        carbs += (e.carbs ?? 0) * q
        fat += (e.fat ?? 0) * q
        if (e.servingWeightG) weightG += e.servingWeightG * q
      }
      return {
        date,
        key,
        kcal,
        protein,
        carbs,
        fat,
        weightG,
        entries: dayEntries.length,
        skipped: skippedKeys.has(key),
      }
    })
  }, [chartDays, entriesByDay, skippedKeys])

  // Everything except the chart (averages, day lists) only covers the selected range.
  const byDay = useMemo(
    () => chartByDay.filter((d) => d.key >= rangeStartKey && d.key <= rangeEndKey),
    [chartByDay, rangeStartKey, rangeEndKey],
  )

  // Averages never include today or skipped days. For "last N days" presets, skipped days are
  // replaced by earlier days so the average always covers N non-skipped days before today.
  const { totals, avg } = useMemo<{ totals: DayTotals; avg: DayTotals }>(() => {
    if (rollingCount && rolling) return { totals: rolling.totals, avg: rolling.avg }
    const counted = byDay.filter((d) => d.entries > 0 && !d.skipped && d.key !== todayKey)
    const sums = counted.reduce<DayTotals>(
      (acc, d) => ({
        kcal: acc.kcal + d.kcal,
        protein: acc.protein + d.protein,
        carbs: acc.carbs + d.carbs,
        fat: acc.fat + d.fat,
      }),
      { kcal: 0, protein: 0, carbs: 0, fat: 0 },
    )
    const n = counted.length || 1
    return {
      totals: sums,
      avg: { kcal: sums.kcal / n, protein: sums.protein / n, carbs: sums.carbs / n, fat: sums.fat / n },
    }
  }, [byDay, rolling, rollingCount, todayKey])

  const topFoods = useMemo<FoodTotals[]>(() => {
    const map = new Map<string, FoodTotals>()
    for (const e of entries) {
      if (skippedKeys.has(e.entryDate)) continue
      if (e.entryDate < rangeStartKey || e.entryDate > rangeEndKey) continue
      const key = e.foodId != null ? `food-${e.foodId}` : `name-${e.name.trim().toLowerCase()}`
      const q = e.quantity || 1
      const kcal = (e.calories / KJ_PER_KCAL) * q
      const protein = e.protein * q
      const carbs = (e.carbs ?? 0) * q
      const fat = (e.fat ?? 0) * q
      const weight = e.servingWeightG ? e.servingWeightG * q : 0
      const existing = map.get(key)
      if (existing) {
        existing.count += 1
        existing.servings += q
        existing.weightG += weight
        existing.kcal += kcal
        existing.protein += protein
        existing.carbs += carbs
        existing.fat += fat
      } else {
        map.set(key, { key, name: e.name, foodId: e.foodId ?? null, count: 1, servings: q, weightG: weight, servingUnit: e.servingUnit ?? null, kcal, protein, carbs, fat })
      }
    }
    return [...map.values()].sort((a, b) => b.count - a.count || b.kcal - a.kcal).slice(0, 10)
  }, [entries, skippedKeys, rangeStartKey, rangeEndKey])

  const weeklyTrends = useMemo(
    () => computeWeeklyTrends(entries, skippedKeys, rangeEndKey, todayKey),
    [entries, skippedKeys, rangeEndKey, todayKey],
  )

  const calTarget = profile?.targetCalories ?? null
  const proteinTarget = profile?.targetProtein ?? null
  const ofTargetCal = calTarget ? Math.round((avg.kcal / calTarget) * 100) : null
  const ofTargetProtein = proteinTarget ? Math.round((avg.protein / proteinTarget) * 100) : null

  const activePreset = matchPreset(range, today)
  const isDefaultRange = activePreset === DEFAULT_PRESET
  const rangeLabel = formatRangeLabel(range, today)
  const presetLabel = PRESETS.find((p) => p.id === activePreset)?.label
  const eyebrow = `${rangeLabel.toUpperCase()} · ${presetLabel ? presetLabel.toUpperCase() : `${days.length} DAYS`}`
  const resetLabel = "Back to last 7 days"
  const dense = chartDays.length > 14
  const barWidth = chartDays.length <= 7 ? "w-2.5 sm:w-3.5" : dense ? "w-1 sm:w-2" : "w-2 sm:w-3"

  const calMax = Math.max(calTarget ?? 0, ...chartByDay.map((d) => d.kcal), 1) * 1.12
  const proteinMax = Math.max(proteinTarget ?? 0, ...chartByDay.map((d) => d.protein), 1) * 1.28
  const anyOver = calTarget != null

  const statCards: StatCard[] = [
    {
      label: "Calories",
      color: "var(--stat-calories)",
      value: Math.round(avg.kcal).toLocaleString(),
      unit: "",
      caption: `${Math.round(totals.kcal).toLocaleString()} total`,
      ofTarget: ofTargetCal,
    },
    {
      label: "Protein",
      color: "var(--stat-protein)",
      value: Math.round(avg.protein).toLocaleString(),
      unit: "g",
      caption: `${Math.round(totals.protein).toLocaleString()}g total`,
      ofTarget: ofTargetProtein,
    },
    {
      label: "Carbs",
      color: "var(--stat-carbs)",
      value: Math.round(avg.carbs).toLocaleString(),
      unit: "g",
      caption: `${Math.round(totals.carbs).toLocaleString()}g total`,
      ofTarget: null,
    },
    {
      label: "Fat",
      color: "var(--stat-fat)",
      value: Math.round(avg.fat).toLocaleString(),
      unit: "g",
      caption: `${Math.round(totals.fat).toLocaleString()}g total`,
      ofTarget: null,
    },
  ]

  const chart = (
    <StatsChart
      days={chartByDay}
      today={today}
      rangeLabel={rangeLabel}
      chartType={chartType}
      onChartTypeChange={setChartType}
      calTarget={calTarget}
      proteinTarget={proteinTarget}
      calMax={calMax}
      proteinMax={proteinMax}
      barWidth={barWidth}
      dense={dense}
      anyOver={anyOver}
    />
  )

  return (
    <div className="flex flex-col gap-6">
      <StatsHeader
        eyebrow={eyebrow}
        range={range}
        rangeLabel={rangeLabel}
        today={today}
        isDefaultRange={isDefaultRange}
        resetLabel={resetLabel}
        onGoToRange={goToRange}
      />

      <StatsSummaryCards statCards={statCards} totals={totals} chart={chart} />

      {/* Desktop: chart card */}
      <Card className="hidden p-6 md:block">{chart}</Card>

      {/* Macro breakdown */}
      <div className="flex flex-col gap-3">
        <h2 className="text-[11px] font-bold uppercase tracking-[.08em] text-faint">Macro breakdown</h2>
        <MacroBreakdown avg={avg} proteinTarget={proteinTarget} />
      </div>

      {/* Weekly trends */}
      <div className="flex flex-col gap-3">
        <h2 className="text-[11px] font-bold uppercase tracking-[.08em] text-faint">Weekly trends</h2>
        <WeeklyTrends weeks={weeklyTrends} calorieTarget={calTarget} />
      </div>

      {/* Day by day */}
      <StatsDaysSection
        days={byDay}
        calTarget={calTarget}
        proteinTarget={proteinTarget}
        today={today}
        dayHref={dayHref}
      />

      {/* Most common foods */}
      <TopFoodsSection
        foods={topFoods}
        totals={totals}
        activeKey={activeFoodKey}
        onActiveChange={setActiveFoodKey}
        onOpenFoodEdit={openFoodEdit}
      />

      <FoodFormDialog
        open={editFoodOpen}
        onOpenChange={setEditFoodOpen}
        food={editFood}
        onSaved={() => setEditFoodOpen(false)}
      />
    </div>
  )
}
