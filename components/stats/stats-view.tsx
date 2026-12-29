"use client"

import Link from "next/link"
import { usePathname, useRouter, useSearchParams } from "next/navigation"
import { useEffect, useMemo, useState, useTransition } from "react"
import { addDays, eachDayOfInterval, format, isSameDay } from "date-fns"
import { ChartColumn, ChartLine, ChevronLeft, ChevronRight } from "lucide-react"
import { getEntriesInRange, getSkippedDaysInRange } from "@/app/actions/entries"
import { getFoodById } from "@/app/actions/foods"
import type { EntryDTO, FoodDTO, ProfileDTO } from "@/lib/types"
import { FoodFormDialog } from "@/components/foods/food-form-dialog"
import { EmptyState } from "@/components/empty-state"
import { Button, buttonVariants } from "@/components/ui/button"
import { Card } from "@/components/ui/card"
import { cn } from "@/lib/utils"
import { round } from "@/lib/format"
import { MacroBadges, MacroIcon } from "@/components/dashboard/macro-badges"
import { ProteinScoreBadges } from "@/components/dashboard/protein-score-badges"
import { CalorieDensityBadge } from "@/components/dashboard/calorie-density-badge"
import { PageLoading } from "@/components/page-loading"
import { TopFoodsDonutChart } from "@/components/stats/top-foods-donut-chart"
import { TimeframePicker } from "@/components/stats/timeframe-picker"
import { MacroBreakdown } from "@/components/stats/macro-breakdown"
import { WeeklyTrends } from "@/components/stats/weekly-trends"
import { computeWeeklyTrends, weeklyTrendStartKey } from "@/lib/stats-insights"
import {
  DEFAULT_PRESET,
  PRESETS,
  formatRangeLabel,
  matchPreset,
  presetRange,
  rangeFromParams,
  rangeToParams,
  shiftRange,
  type DateRange,
  type PresetId,
} from "@/lib/stats-range"
import { loadRollingAverage, pickAverageDayKeys, type RollingAverage } from "@/lib/rolling-average"

const KJ_PER_KCAL = 4.184
const CHART_LOOKBACK_DAYS = 120

const ROLLING_PRESET_DAYS: Partial<Record<PresetId, number>> = {
  last7: 7,
  last14: 14,
  last21: 21,
  last28: 28,
}

type ChartType = "bar" | "line"

  const ROW_GRID = "grid grid-cols-[40px_1fr_120px_112px_60px_60px_132px_20px] items-center gap-x-3"
  const FOOD_ROW_GRID = "grid grid-cols-[60px_1fr_80px_90px_120px_112px_60px_60px] items-center gap-x-3"

type FoodTotals = {
  key: string
  name: string
  foodId: number | null
  count: number
  servings: number
  weightG: number
  servingUnit: "g" | "ml" | null
  kcal: number
  protein: number
  carbs: number
  fat: number
}

export function StatsView({ profile }: { profile: ProfileDTO | null }) {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()

  const range = useMemo(() => rangeFromParams(new URLSearchParams(searchParams.toString())), [searchParams])
  const rangeStartKey = format(range.from, "yyyy-MM-dd")
  const rangeEndKey = format(range.to, "yyyy-MM-dd")

  function goToRange(next: DateRange) {
    const params = new URLSearchParams(searchParams.toString())
    params.delete("d")
    params.delete("f")
    params.delete("t")
    const rangeParams = rangeToParams(next)
    if (rangeParams) {
      params.set("f", rangeParams.f)
      params.set("t", rangeParams.t)
    }
    const query = params.toString()
    router.push(query ? `${pathname}?${query}` : pathname, { scroll: false })
  }

  function dayHref(date: Date) {
    return isSameDay(date, new Date()) ? "/" : `/?d=${format(date, "ddMMyyyy")}`
  }

  const [entries, setEntries] = useState<EntryDTO[]>([])
  const [skippedKeys, setSkippedKeys] = useState<Set<string>>(new Set())
  const [rolling, setRolling] = useState<RollingAverage | null>(null)
  const [hasLoaded, setHasLoaded] = useState(false)
  const todayKey = format(new Date(), "yyyy-MM-dd")
  const rollingCount = useMemo(() => {
    const preset = matchPreset(range)
    return preset ? (ROLLING_PRESET_DAYS[preset] ?? null) : null
  }, [range])
  const [, startTransition] = useTransition()
  const [editFood, setEditFood] = useState<FoodDTO | null>(null)
  const [editFoodOpen, setEditFoodOpen] = useState(false)
  const [activeFoodKey, setActiveFoodKey] = useState<string | null>(null)
  const [chartType, setChartType] = useState<ChartType>("bar")

  async function openFoodEdit(foodId: number | null) {
    if (!foodId) return
    const food = await getFoodById(foodId)
    if (!food) return
    setEditFood(food)
    setEditFoodOpen(true)
  }

  const [chartStartKey, setChartStartKey] = useState<string | null>(null)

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

  useEffect(() => {
    let cancelled = false
    startTransition(async () => {
      const lookbackStart = format(addDays(new Date(`${rangeStartKey}T00:00:00`), -CHART_LOOKBACK_DAYS), "yyyy-MM-dd")
      // Weekly trends reach back fixed weeks from the range end, so load skipped days and
      // entries from whichever window starts earlier.
      const trendsStartKey = weeklyTrendStartKey(rangeEndKey)
      const skippedStartKey = trendsStartKey < lookbackStart ? trendsStartKey : lookbackStart
      const [skipped, rollingResult] = await Promise.all([
        getSkippedDaysInRange(skippedStartKey, rangeEndKey),
        rollingCount ? loadRollingAverage(rollingCount) : Promise.resolve(null),
      ])
      const skippedSet = new Set(skipped)
      const skippedInRange = skipped.filter((k) => k >= rangeStartKey && k <= rangeEndKey).length

      let extraStartKey = rangeStartKey
      if (rollingCount) {
        // "Last N days": N complete non-skipped days before today, any skipped days between them, plus today.
        const dayKeys = pickAverageDayKeys(rollingCount, skippedSet)
        const oldest = dayKeys[dayKeys.length - 1]
        if (oldest) extraStartKey = oldest
      } else {
        let remaining = skippedInRange
        for (let offset = 1; remaining > 0 && offset <= CHART_LOOKBACK_DAYS; offset++) {
          const key = format(addDays(new Date(`${rangeStartKey}T00:00:00`), -offset), "yyyy-MM-dd")
          extraStartKey = key
          if (!skippedSet.has(key)) remaining--
        }
      }

      const rowsStartKey = trendsStartKey < extraStartKey ? trendsStartKey : extraStartKey
      const rows = await getEntriesInRange(rowsStartKey, rangeEndKey)
      if (cancelled) return
      setEntries(rows)
      setSkippedKeys(skippedSet)
      setChartStartKey(extraStartKey)
      setRolling(rollingResult)
      setHasLoaded(true)
    })
    return () => {
      cancelled = true
    }
  }, [rangeStartKey, rangeEndKey, rollingCount])

  const chartByDay = useMemo(() => {
    return chartDays.map((date) => {
      const key = format(date, "yyyy-MM-dd")
      const dayEntries = entries.filter((e) => e.entryDate === key)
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
  }, [chartDays, entries, skippedKeys])

  // Everything except the chart (averages, day lists) only covers the selected range.
  const byDay = useMemo(
    () => chartByDay.filter((d) => d.key >= rangeStartKey && d.key <= rangeEndKey),
    [chartByDay, rangeStartKey, rangeEndKey],
  )
  const hasData = byDay.some((d) => d.entries > 0 && !d.skipped)

  // Averages never include today or skipped days. For "last N days" presets, skipped days are
  // replaced by earlier days so the average always covers N non-skipped days before today.
  const { totals, avg } = useMemo(() => {
    if (rollingCount && rolling) return { totals: rolling.totals, avg: rolling.avg }
    const counted = byDay.filter((d) => d.entries > 0 && !d.skipped && d.key !== todayKey)
    const sums = counted.reduce(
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

  const today = new Date()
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

  const statCards = [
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
      ofTarget: null as number | null,
    },
    {
      label: "Fat",
      color: "var(--stat-fat)",
      value: Math.round(avg.fat).toLocaleString(),
      unit: "g",
      caption: `${Math.round(totals.fat).toLocaleString()}g total`,
      ofTarget: null as number | null,
    },
  ]

  function chart() {
    return (
      <>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted-foreground">
          <LegendDot className="bg-primary" label="Calories" />
          <LegendDot className="bg-protein-bar" label="Protein" />
          <LegendDot className="bg-cal-over" label="Over target" />
          <div className="hidden items-center gap-4 md:ml-auto md:flex">
            {calTarget ? <DashLegend colorVar="var(--primary)" label={`${calTarget.toLocaleString()} kcal target`} /> : null}
            {proteinTarget ? <DashLegend colorVar="var(--protein-bar)" label={`${proteinTarget}g protein target`} /> : null}
          </div>
          <ChartTypeToggle value={chartType} onChange={setChartType} />
        </div>

        <div className="relative mt-4 h-56 w-full">
          {calTarget ? (
            <TargetLine frac={calTarget / calMax} colorVar="var(--primary)" label={`${calTarget.toLocaleString()} kcal`} />
          ) : null}
          {proteinTarget ? (
            <TargetLine frac={proteinTarget / proteinMax} colorVar="var(--protein-bar)" label={`${proteinTarget}g protein`} />
          ) : null}
          {chartType === "line" ? (
            <LineSeries
              points={chartByDay.map((d) => {
                const active = d.entries > 0 && !d.skipped
                return {
                  key: d.key,
                  active,
                  calFrac: Math.min(1, d.kcal / calMax),
                  proFrac: Math.min(1, d.protein / proteinMax),
                  over: calTarget != null && d.kcal > calTarget * 1.05,
                  kcal: d.kcal,
                  protein: d.protein,
                  isToday: isSameDay(d.date, today),
                }
              })}
            />
          ) : (
          <div
            className="absolute inset-0 grid"
            style={{ gridTemplateColumns: `repeat(${chartByDay.length}, minmax(0, 1fr))` }}
          >
            {chartByDay.map((d) => {
              const empty = d.entries === 0
              const inactive = empty || d.skipped
              const over = anyOver && calTarget != null && d.kcal > calTarget * 1.05
              const isToday = isSameDay(d.date, today)
              const calH = inactive ? 1.5 : Math.max(4, Math.min(100, (d.kcal / calMax) * 100))
              const proH = inactive ? 1.5 : Math.max(4, Math.min(100, (d.protein / proteinMax) * 100))
              const calColor = inactive ? "var(--track)" : over ? "var(--cal-over)" : "var(--primary)"
              const proColor = inactive ? "var(--track)" : "var(--protein-bar)"
              return (
                <div
                  key={d.key}
                  className={cn("flex items-end justify-center", dense ? "gap-px sm:gap-0.5" : "gap-1 sm:gap-1.5")}
                  title={d.skipped ? "Skipped — not counted" : undefined}
                >
                  <span
                    className={cn("rounded-t-md", barWidth, dense && "rounded-t-sm")}
                    style={{ height: `${calH}%`, backgroundColor: calColor, opacity: isToday && !inactive ? 0.6 : 1 }}
                    title={`${Math.round(d.kcal)} kcal`}
                  />
                  <span
                    className={cn("rounded-t-md", barWidth, dense && "rounded-t-sm")}
                    style={{ height: `${proH}%`, backgroundColor: proColor, opacity: isToday && !inactive ? 0.6 : 1 }}
                    title={`${Math.round(d.protein)}g protein`}
                  />
                </div>
              )
            })}
          </div>
          )}
        </div>
      </>
    )
  }

  return (
    <div className="flex flex-col gap-6">
      <header>
        {/* Desktop */}
        <div className="hidden items-start justify-between gap-4 md:flex">
          <div>
            <p className="text-[12px] font-bold uppercase tracking-[0.12em] text-faint">{eyebrow}</p>
            <div className="mt-1 flex items-center gap-3">
              <h1 className="font-display text-[40px] font-semibold leading-none tracking-[-0.5px] text-balance">
                Nutrition Stats
              </h1>
              {!isDefaultRange ? (
                <button
                  type="button"
                  onClick={() => goToRange(presetRange(DEFAULT_PRESET))}
                  className="text-sm font-semibold text-primary underline-offset-2 hover:underline"
                >
                  {resetLabel}
                </button>
              ) : null}
            </div>
          </div>
          <div className="flex items-center gap-2">
            <TimeframePicker range={range} onChange={goToRange} />
            <button
              type="button"
              onClick={() => goToRange(shiftRange(range, -1))}
              aria-label="Previous period"
              className="flex size-9 items-center justify-center rounded-full bg-card text-muted-foreground transition-colors hover:bg-card-hover hover:text-foreground"
            >
              <ChevronLeft className="size-4" />
            </button>
            <button
              type="button"
              onClick={() => goToRange(shiftRange(range, 1))}
              aria-label="Next period"
              className="flex size-9 items-center justify-center rounded-full bg-card text-muted-foreground transition-colors hover:bg-card-hover hover:text-foreground"
            >
              <ChevronRight className="size-4" />
            </button>
          </div>
        </div>
        {/* Mobile */}
        <div className="flex flex-col gap-4 md:hidden">
          <h1 className="font-display text-[34px] font-semibold leading-none tracking-[-0.4px] text-balance">
            Nutrition Stats
          </h1>
          <TimeframePicker range={range} onChange={goToRange} className="[&>*]:min-w-0 [&>*]:flex-1 [&>*]:justify-center" />
          <div className="flex items-center justify-between gap-1 rounded-lg bg-card px-2 py-1.5">
            <button
              type="button"
              onClick={() => goToRange(shiftRange(range, -1))}
              aria-label="Previous period"
              className="flex size-8 items-center justify-center rounded-full text-muted-foreground transition-colors hover:text-foreground"
            >
              <ChevronLeft className="size-4" />
            </button>
            <div className="flex min-w-0 items-center gap-2 text-sm font-bold tabular-nums">
              <span className="truncate">{rangeLabel}</span>
              {isDefaultRange ? (
                <span className="shrink-0 font-semibold text-primary">Last 7 days</span>
              ) : (
                <button
                  type="button"
                  onClick={() => goToRange(presetRange(DEFAULT_PRESET))}
                  className="shrink-0 font-semibold text-primary underline-offset-2 hover:underline"
                >
                  Reset
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => goToRange(shiftRange(range, 1))}
              aria-label="Next period"
              className="flex size-8 items-center justify-center rounded-full text-muted-foreground transition-colors hover:text-foreground"
            >
              <ChevronRight className="size-4" />
            </button>
          </div>
        </div>
      </header>

      {!hasLoaded ? (
        <PageLoading label="Loading your stats…" />
      ) : !hasData ? (
        <EmptyState
          icon={ChartColumn}
          title="No meals logged in this period"
          description={`Nothing was logged between ${rangeLabel}. Log a meal for today, or pick another timeframe to see your averages, trends, and top foods.`}
          action={
            <>
              <Link
                href="/"
                className={buttonVariants({ className: "h-10 gap-2 rounded-full px-5 text-sm font-bold" })}
              >
                Log today&apos;s meals
              </Link>
              {!isDefaultRange ? (
                <Button
                  variant="secondary"
                  onClick={() => goToRange(presetRange(DEFAULT_PRESET))}
                  className="h-10 rounded-full px-5 text-sm font-bold"
                >
                  {resetLabel}
                </Button>
              ) : null}
            </>
          }
        />
      ) : (
      <>
      {/* Desktop: 4 stat cards */}
      <div className="hidden grid-cols-2 gap-4 md:grid lg:grid-cols-4">
        {statCards.map((s, idx) => (
          <div key={s.label} className="relative rounded-xl border border-border bg-card p-5 transition-colors hover:border-primary/25 hover:bg-card-hover">
            <p className="text-[11px] font-bold uppercase tracking-[.08em]" style={{ color: s.color }}>
              {s.label}
            </p>
            {idx === 1 && (
              <div className="absolute right-5 top-5">
                <ProteinScoreBadges proteinG={totals.protein} kcal={totals.kcal} size="sm" />
              </div>
            )}
            <div className="mt-2 flex items-baseline gap-1.5">
              <p className="text-3xl font-bold tabular-nums leading-none">
                {s.value}
              </p>
              {s.unit ? <span className="text-sm font-semibold text-faint">{s.unit}</span> : null}
              <span className="text-sm font-medium text-faint">/ day</span>
              {s.ofTarget != null ? (
                <span className="text-sm font-bold text-primary">{s.ofTarget}%</span>
              ) : null}
            </div>
            {s.caption ? (
              <p className="mt-2 text-[14px] text-faint">{s.caption}</p>
            ) : null}
          </div>
        ))}
      </div>

      {/* Desktop: chart card */}
      <Card className="hidden p-6 md:block">{chart()}</Card>

      {/* Mobile: combined stats + chart card */}
      <Card className="gap-0 border-0 bg-transparent p-0 md:border md:bg-card md:p-5 md:hidden">
        <div className="grid grid-cols-2 gap-x-4 gap-y-6">
          {statCards.map((s, i) => (
            <div key={s.label} className={cn("flex flex-col", i % 2 === 1 && "border-l border-border pl-4")}>
              <div className="flex items-start justify-between gap-2">
                <p className="text-[11px] font-bold uppercase tracking-[.07em]" style={{ color: s.color }}>
                  {s.label}
                </p>
                {i === 1 && (
                  <ProteinScoreBadges proteinG={totals.protein} kcal={totals.kcal} size="sm" />
                )}
              </div>
              <div className="mt-1.5 flex items-baseline gap-1">
                <p className="text-2xl font-bold leading-none tabular-nums">
                  {s.value}
                </p>
                {s.unit ? <span className="text-base font-semibold text-faint">{s.unit}</span> : null}
                <span className="text-xs text-faint">/ day</span>
              </div>
              <p className="mt-1.5 flex flex-wrap items-baseline gap-1 text-xs text-faint">
                <span>{s.caption}</span>
                {s.ofTarget != null ? (
                  <>
                    <span>·</span>
                    <span className="font-bold text-primary">{s.ofTarget}%</span>
                  </>
                ) : null}
              </p>
            </div>
          ))}
        </div>
        <div className="mt-6">{chart()}</div>
      </Card>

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
      <div className="flex flex-col gap-3">
        <h2 className="text-[11px] font-bold uppercase tracking-[.08em] text-faint">Days</h2>

        {/* Desktop table */}
        <div className="hidden flex-col md:flex">
          <div
            className={cn(
              ROW_GRID,
              "border-b border-border px-2 pb-2 text-[10.5px] font-bold uppercase tracking-[.08em] text-faint",
            )}
          >
            <span />
            <span>Day</span>
            <span>Kcal</span>
            <span>Protein</span>
            <span>Carbs</span>
            <span>Fat</span>
            <span className="text-right">Scores</span>
            <span />
          </div>
          <ul className="mt-1 flex flex-col">
            {byDay.map((d) => {
              const empty = d.entries === 0
              const over = calTarget != null && d.kcal > calTarget
              const isToday = isSameDay(d.date, today)
              const fullDay = format(d.date, "EEEE")
              const dateLabel = format(d.date, "MMM d")
              const calPct = calTarget ? Math.round((d.kcal / calTarget) * 100) : null
              const proPct = proteinTarget ? Math.round((d.protein / proteinTarget) * 100) : null

              if (d.skipped) {
                return (
                  <li key={d.key} className={cn(ROW_GRID, "rounded-[4px] px-2 py-3 opacity-70")}>
                    <MiniBars empty />
                    <Link href={dayHref(d.date)} className="min-w-0 text-sm">
                      <span className="font-bold text-muted-foreground line-through">{fullDay}</span>{" "}
                      <span className="text-faint">{dateLabel}</span>
                      <span className="ml-2 rounded-full bg-card px-2 py-0.5 text-[11px] font-semibold text-muted-foreground no-underline">
                        Skipped
                      </span>
                    </Link>
                    <span className="col-span-5 text-[13px] text-faint">
                      Not counted{d.entries > 0 ? ` · ${d.entries} ${d.entries === 1 ? "entry" : "entries"} kept` : ""}
                    </span>
                    <ChevronRight className="size-4 justify-self-end text-faint" />
                  </li>
                )
              }

              if (empty) {
                return (
                  <li key={d.key} className={cn(ROW_GRID, "rounded-[4px] px-2 py-3")}>
                    <MiniBars empty />
                    <span className="text-sm">
                      <span className="font-bold text-muted-foreground">{fullDay}</span>{" "}
                      <span className="text-faint">{dateLabel} · Nothing logged yet</span>
                    </span>
                    <span className="col-span-6" />
                  </li>
                )
              }

              return (
                <li key={d.key} className={cn(ROW_GRID, "rounded-[4px] px-2 py-3 hover:bg-card-hover")}>
                  <MiniBars
                    calPct={calTarget ? (d.kcal / calTarget) * 100 : 100}
                    proPct={proteinTarget ? (d.protein / proteinTarget) * 100 : 100}
                    over={over}
                  />
                  <Link href={dayHref(d.date)} className="min-w-0">
                    <span className="flex items-center gap-2">
                      <span className="font-bold">{fullDay}</span>
                      {isToday ? (
                        <span className="text-xs font-semibold text-primary">Today</span>
                      ) : over ? (
                        <span className="text-xs font-semibold text-cal-over">
                          +{Math.round(d.kcal - (calTarget ?? 0))} over
                        </span>
                      ) : null}
                    </span>
                    <span className="block text-xs text-faint">{dateLabel}</span>
                  </Link>
                  <span className="flex items-center gap-1.5 text-[13px] font-bold tabular-nums">
                    <MacroIcon macro="calories" />
                    {Math.round(d.kcal)}
                    {calPct != null ? <span className="font-normal text-faint">({calPct}%)</span> : null}
                  </span>
                  <span className="flex items-center gap-1.5 text-[13px] font-bold tabular-nums">
                    <MacroIcon macro="protein" />
                    {Math.round(d.protein)}
                    {proPct != null ? <span className="font-normal text-faint">({proPct}%)</span> : null}
                  </span>
                  <span className="flex items-center gap-1.5 text-[13px] font-bold tabular-nums">
                    <MacroIcon macro="carbs" />
                    {Math.round(d.carbs)}
                  </span>
                  <span className="flex items-center gap-1.5 text-[13px] font-bold tabular-nums">
                    <MacroIcon macro="fat" />
                    {Math.round(d.fat)}
                  </span>
                  <div className="flex items-center justify-end gap-1.5">
                    <ProteinScoreBadges proteinG={d.protein} kcal={d.kcal} />
                    <CalorieDensityBadge kcal={d.kcal} servingSize={d.weightG > 0 ? String(round(d.weightG, 0)) : null} />
                  </div>
                  <ChevronRight className="size-4 justify-self-end text-faint" />
                </li>
              )
            })}
          </ul>
        </div>

        {/* Mobile stacked list */}
        <Card className="gap-0 border-0 bg-transparent p-0 md:border md:bg-card md:hidden">
          <ul className="flex flex-col">
            {byDay.map((d) => {
              const empty = d.entries === 0
              const over = calTarget != null && d.kcal > calTarget
              const isToday = isSameDay(d.date, today)
              const fullDay = format(d.date, "EEEE")
              const dateLabel = format(d.date, "MMM d")

              if (d.skipped) {
                return (
                  <li key={d.key} className="border-t border-border/60 first:border-t-0">
                    <Link href={dayHref(d.date)} className="flex items-center gap-3 px-5 py-4 opacity-70 transition-colors hover:bg-card-hover">
                      <MiniBars empty />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-muted-foreground line-through">{fullDay}</span>
                          <span className="text-sm text-faint">{dateLabel}</span>
                          <span className="rounded-full bg-card px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">
                            Skipped
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-faint">
                          Not counted{d.entries > 0 ? ` · ${d.entries} ${d.entries === 1 ? "entry" : "entries"} kept` : ""}
                        </p>
                      </div>
                    </Link>
                  </li>
                )
              }

              if (empty) {
                return (
                  <li key={d.key} className="flex items-center gap-3 border-t border-border/60 px-5 py-4 first:border-t-0">
                    <MiniBars empty />
                    <p className="text-sm">
                      <span className="font-bold text-muted-foreground">{fullDay}</span>{" "}
                      <span className="text-faint">{dateLabel} · Nothing logged yet</span>
                    </p>
                  </li>
                )
              }

              const calPct = calTarget ? Math.round((d.kcal / calTarget) * 100) : null
              const proPct = proteinTarget ? Math.round((d.protein / proteinTarget) * 100) : null
              return (
                <li key={d.key} className="border-t border-border/60 first:border-t-0">
                  <Link href={dayHref(d.date)} className="flex items-center gap-3 px-5 py-4 transition-colors hover:bg-card-hover">
                    <MiniBars
                      calPct={calTarget ? (d.kcal / calTarget) * 100 : 100}
                      proPct={proteinTarget ? (d.protein / proteinTarget) * 100 : 100}
                      over={over}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="font-bold">{fullDay}</span>
                        <span className="text-sm text-faint">{dateLabel}</span>
                        {isToday ? (
                          <span className="text-xs font-semibold text-primary">Today</span>
                        ) : over ? (
                          <span className="text-xs font-semibold text-cal-over">
                            +{Math.round(d.kcal - (calTarget ?? 0))} over
                          </span>
                        ) : null}
                        <ChevronRight className="ml-auto size-4 shrink-0 text-faint" />
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                        <MacroBadges kcal={Math.round(d.kcal)} kcalPct={calPct} protein={d.protein} proteinPct={proPct} carbs={d.carbs} fat={d.fat} />
                        <div className="flex items-center gap-1.5">
                          <ProteinScoreBadges proteinG={d.protein} kcal={d.kcal} />
                          <CalorieDensityBadge kcal={d.kcal} servingSize={d.weightG > 0 ? String(round(d.weightG, 0)) : null} />
                        </div>
                      </div>
                    </div>
                  </Link>
                </li>
              )
            })}
          </ul>
        </Card>
      </div>

      {/* Most common foods */}
      {topFoods.length > 0 ? (
        <div className="flex flex-col gap-3">
          <h2 className="text-[11px] font-bold uppercase tracking-[.08em] text-faint">Most common foods</h2>

          <TopFoodsDonutChart
            foods={topFoods}
            totalKcal={totals.kcal}
            totalProtein={totals.protein}
            activeKey={activeFoodKey}
            onActiveChange={setActiveFoodKey}
          />

          {/* Desktop table */}
          <div className="hidden flex-col md:flex">
            <div
              className={cn(
                FOOD_ROW_GRID,
                "border-b border-border px-2 pb-2 text-[10.5px] font-bold uppercase tracking-[.08em] text-faint",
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
              {topFoods.map((f) => {
                const kcalPct = totals.kcal > 0 ? Math.round((f.kcal / totals.kcal) * 100) : null
                const proteinPct = totals.protein > 0 ? Math.round((f.protein / totals.protein) * 100) : null
                const unit = f.servingUnit ?? 'g'
                return (
                  <li
                    key={f.key}
                    onMouseEnter={() => setActiveFoodKey(f.key)}
                    onMouseLeave={() => setActiveFoodKey(null)}
                    className={cn(
                      FOOD_ROW_GRID,
                      "rounded-[4px] px-2 py-3 transition-colors hover:bg-card-hover",
                      activeFoodKey === f.key && "bg-card-hover",
                    )}
                  >
                    <span className="text-right text-[13px] font-bold tabular-nums">
                      {f.count}
                      <span className="font-normal text-faint"> ×</span>
                    </span>
                    {f.foodId ? (
                      <button
                        type="button"
                        onClick={() => openFoodEdit(f.foodId)}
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
              {topFoods.map((f) => {
                const kcalPct = totals.kcal > 0 ? Math.round((f.kcal / totals.kcal) * 100) : null
                const proteinPct = totals.protein > 0 ? Math.round((f.protein / totals.protein) * 100) : null
                return (
                  <li key={f.key} className="border-t border-border/60 px-5 py-4 first:border-t-0">
                    <div className="flex items-center gap-2">
                      {f.foodId ? (
                        <button
                          type="button"
                          onClick={() => openFoodEdit(f.foodId)}
                          className="min-w-0 truncate text-left font-bold hover:underline"
                        >
                          {f.name}
                        </button>
                      ) : (
                        <span className="min-w-0 truncate font-bold">{f.name}</span>
                      )}
                      <span className="ml-auto shrink-0 text-xs font-semibold tabular-nums text-faint">
                        {f.count}×{f.weightG > 0 ? ` · ${Math.round(f.weightG).toLocaleString()}${f.servingUnit ?? 'g'}` : ""}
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
      ) : null}
      </>
      )}

      <FoodFormDialog
        open={editFoodOpen}
        onOpenChange={setEditFoodOpen}
        food={editFood}
        onSaved={() => setEditFoodOpen(false)}
      />
    </div>
  )
}

function LegendDot({ className, label }: { className: string; label: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className={cn("size-2.5 rounded-full", className)} aria-hidden />
      {label}
    </span>
  )
}

function DashLegend({ colorVar, label }: { colorVar: string; label: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className="h-0 w-5 border-t-2 border-dashed" style={{ borderColor: colorVar }} aria-hidden />
      {label}
    </span>
  )
}

function ChartTypeToggle({ value, onChange }: { value: ChartType; onChange: (value: ChartType) => void }) {
  const options: { type: ChartType; label: string; Icon: typeof ChartColumn }[] = [
    { type: "bar", label: "Bar chart", Icon: ChartColumn },
    { type: "line", label: "Line chart", Icon: ChartLine },
  ]
  return (
    <div role="group" aria-label="Chart type" className="ml-auto flex items-center gap-0.5 rounded-full bg-track p-0.5 md:ml-2">
      {options.map(({ type, label, Icon }) => (
        <button
          key={type}
          type="button"
          aria-label={label}
          aria-pressed={value === type}
          onClick={() => onChange(type)}
          className={cn(
            "flex size-7 items-center justify-center rounded-full transition-colors",
            value === type ? "bg-card-hover text-foreground" : "text-faint hover:text-foreground",
          )}
        >
          <Icon className="size-4" aria-hidden />
        </button>
      ))}
    </div>
  )
}

type LinePoint = {
  key: string
  active: boolean
  calFrac: number
  proFrac: number
  over: boolean
  kcal: number
  protein: number
  isToday: boolean
}

function buildPath(points: LinePoint[], pick: (p: LinePoint) => number) {
  let path = ""
  let drawing = false
  points.forEach((p, i) => {
    if (!p.active) {
      drawing = false
      return
    }
    const x = ((i + 0.5) / points.length) * 100
    const y = 100 - pick(p) * 100
    path += `${drawing ? "L" : "M"}${x.toFixed(3)} ${y.toFixed(3)} `
    drawing = true
  })
  return path
}

function LineSeries({ points }: { points: LinePoint[] }) {
  const series = [
    { id: "cal", color: "var(--primary)", pick: (p: LinePoint) => p.calFrac },
    { id: "pro", color: "var(--protein-bar)", pick: (p: LinePoint) => p.proFrac },
  ]
  return (
    <div className="absolute inset-0">
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible" aria-hidden>
        {series.map((s) => (
          <path
            key={s.id}
            d={buildPath(points, s.pick)}
            fill="none"
            stroke={s.color}
            strokeWidth={2.5}
            strokeLinecap="round"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
        ))}
      </svg>
      {points.map((p, i) => {
        if (!p.active) {
          return (
            <span
              key={p.key}
              className="absolute bottom-0 size-2 -translate-x-1/2 rounded-full bg-track"
              style={{ left: `${((i + 0.5) / points.length) * 100}%` }}
              aria-hidden
            />
          )
        }
        const left = `${((i + 0.5) / points.length) * 100}%`
        const dotOpacity = p.isToday ? 0.7 : 1
        return (
          <span key={p.key}>
            <span
              className="absolute size-3 -translate-x-1/2 translate-y-1/2 rounded-full ring-2 ring-card"
              style={{ left, bottom: `${p.calFrac * 100}%`, backgroundColor: p.over ? "var(--cal-over)" : "var(--primary)", opacity: dotOpacity }}
              title={`${Math.round(p.kcal)} kcal`}
            />
            <span
              className="absolute size-3 -translate-x-1/2 translate-y-1/2 rounded-full ring-2 ring-card"
              style={{ left, bottom: `${p.proFrac * 100}%`, backgroundColor: "var(--protein-bar)", opacity: dotOpacity }}
              title={`${Math.round(p.protein)}g protein`}
            />
          </span>
        )
      })}
    </div>
  )
}

function TargetLine({ frac, colorVar, label }: { frac: number; colorVar: string; label: string }) {
  const bottom = Math.min(100, Math.max(0, frac * 100))
  return (
    <div className="pointer-events-none absolute inset-x-0" style={{ bottom: `${bottom}%` }} aria-hidden>
      <div className="h-0 w-full border-t border-dashed" style={{ borderColor: colorVar }} />
      <span className="absolute right-0 top-1 text-[11px] font-semibold" style={{ color: colorVar }}>
        {label}
      </span>
    </div>
  )
}

function MiniBars({
  calPct = 0,
  proPct = 0,
  over = false,
  empty = false,
}: {
  calPct?: number
  proPct?: number
  over?: boolean
  empty?: boolean
}) {
  const calFill = empty ? 0 : Math.max(8, Math.min(100, calPct))
  const proFill = empty ? 0 : Math.max(8, Math.min(100, proPct))
  return (
    <div className="flex h-10 shrink-0 items-end gap-1">
      <span className="relative flex h-full w-[5px] items-end overflow-hidden rounded-full bg-track">
        {!empty ? (
          <span
            className="w-full rounded-full"
            style={{ height: `${calFill}%`, backgroundColor: over ? "var(--cal-over)" : "var(--primary)" }}
          />
        ) : null}
      </span>
      <span className="relative flex h-full w-[5px] items-end overflow-hidden rounded-full bg-track">
        {!empty ? (
          <span className="w-full rounded-full" style={{ height: `${proFill}%`, backgroundColor: "var(--protein-bar)" }} />
        ) : null}
      </span>
    </div>
  )
}
