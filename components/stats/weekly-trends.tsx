"use client"

import {
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  ReferenceLine,
  XAxis,
  YAxis,
} from "recharts"
import { Minus, TrendingDown, TrendingUp } from "lucide-react"
import { Card } from "@/components/ui/card"
import {
  ChartContainer,
  ChartTooltip,
  type ChartConfig,
} from "@/components/ui/chart"
import type { WeeklyTrendPoint } from "@/lib/stats-insights"

const chartConfig = {
  kcal: { label: "Calories / day", color: "var(--primary)" },
  protein: { label: "Protein / day", color: "var(--protein-bar)" },
} satisfies ChartConfig

type WeeklyTooltipProps = {
  active?: boolean
  payload?: ReadonlyArray<{ payload?: WeeklyTrendPoint }>
}

function WeeklyTooltip({ active, payload }: WeeklyTooltipProps) {
  const point = payload?.[0]?.payload
  if (!active || !point || point.kcal == null) return null

  const rows = [
    { key: "kcal", label: "Calories", value: `${Math.round(point.kcal).toLocaleString()} kcal`, color: "var(--primary)" },
    { key: "protein", label: "Protein", value: `${Math.round(point.protein ?? 0)} g`, color: "var(--macro-protein)" },
    { key: "carbs", label: "Carbs", value: `${Math.round(point.carbs ?? 0)} g`, color: "var(--macro-carbs)" },
    { key: "fat", label: "Fat", value: `${Math.round(point.fat ?? 0)} g`, color: "var(--macro-fat)" },
  ]

  return (
    <div className="grid min-w-44 gap-1.5 rounded-lg border border-border/50 bg-background px-2.5 py-2 text-xs shadow-xl">
      <div className="font-medium">
        {point.rangeLabel}
        {point.partial ? <span className="font-normal text-faint"> · so far</span> : null}
      </div>
      {rows.map((row) => (
        <div key={row.key} className="flex items-center justify-between gap-4">
          <span className="flex items-center gap-1.5 text-muted-foreground">
            <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: row.color }} aria-hidden />
            {row.label}
          </span>
          <span className="font-mono font-medium tabular-nums">{row.value}</span>
        </div>
      ))}
      <div className="text-[11px] text-faint">
        Average per logged day · {point.daysLogged} {point.daysLogged === 1 ? "day" : "days"} logged
      </div>
    </div>
  )
}

function Delta({
  change,
  unit,
}: {
  change: number | null
  unit: string
}) {
  if (change == null) {
    return <span className="text-[11px] font-medium text-faint">No prior week</span>
  }
  const rounded = Math.round(Math.abs(change))
  const Icon = rounded === 0 ? Minus : change > 0 ? TrendingUp : TrendingDown
  return (
    <span className="flex items-center gap-1 text-[11px] font-semibold text-muted-foreground">
      <Icon className="size-3.5 shrink-0" aria-hidden />
      <span className="tabular-nums">
        {change > 0 ? "+" : change < 0 ? "−" : ""}
        {rounded.toLocaleString()}
        {unit}
      </span>
      <span className="hidden font-normal text-faint sm:inline">vs prior wk</span>
    </span>
  )
}

export function WeeklyTrends({
  weeks,
  calorieTarget,
}: {
  weeks: WeeklyTrendPoint[]
  calorieTarget: number | null
}) {
  const logged = weeks.filter((w) => w.daysLogged > 0 && w.kcal != null)
  const latest = logged[logged.length - 1]
  const prior = logged[logged.length - 2]
  const avgKcal =
    logged.length > 0 ? logged.reduce((sum, w) => sum + (w.kcal ?? 0), 0) / logged.length : null

  if (!latest || avgKcal == null) {
    return (
      <Card className="p-5 md:p-6">
        <p className="text-sm text-muted-foreground">
          Weekly trends appear once you&apos;ve logged a few days of food.
        </p>
      </Card>
    )
  }

  const kcalDelta = prior?.kcal != null ? latest.kcal! - prior.kcal : null
  const proteinDelta =
    prior?.protein != null && latest.protein != null ? latest.protein - prior.protein : null

  return (
    <Card className="gap-5 p-5 md:p-6">
      <p className="text-sm text-muted-foreground">
        Average per logged day, by calendar week (Mon–Sun). Skipped days and today aren&apos;t counted.
      </p>

      <div className="grid grid-cols-3 gap-3 sm:gap-5">
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-[.08em] text-stat-calories">
            Calories / day
          </p>
          <p className="mt-1.5 flex items-baseline gap-1">
            <span className="text-lg font-extrabold leading-none tabular-nums sm:text-2xl">
              {Math.round(latest.kcal ?? 0).toLocaleString()}
            </span>
            <span className="hidden text-xs font-semibold text-faint sm:inline">kcal</span>
          </p>
          <div className="mt-1.5">
            <Delta change={kcalDelta} unit=" kcal" />
          </div>
        </div>
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-[.08em] text-stat-protein">
            Protein / day
          </p>
          <p className="mt-1.5 flex items-baseline gap-1">
            <span className="text-lg font-extrabold leading-none tabular-nums sm:text-2xl">
              {Math.round(latest.protein ?? 0).toLocaleString()}
            </span>
            <span className="text-xs font-semibold text-faint">g</span>
          </p>
          <div className="mt-1.5">
            <Delta change={proteinDelta} unit=" g" />
          </div>
        </div>
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-[.08em] text-faint">
            {weeks.length}-week avg
          </p>
          <p className="mt-1.5 flex items-baseline gap-1">
            <span className="text-lg font-extrabold leading-none tabular-nums sm:text-2xl">
              {Math.round(avgKcal).toLocaleString()}
            </span>
            <span className="hidden text-xs font-semibold text-faint sm:inline">kcal</span>
          </p>
          <p className="mt-1.5 text-[11px] font-medium text-faint">
            {logged.length} of {weeks.length} weeks logged
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-full bg-primary" aria-hidden />
          Calories / day
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-full bg-protein-bar" aria-hidden />
          Protein / day
        </span>
        {calorieTarget ? (
          <span className="flex items-center gap-1.5">
            <span
              className="h-0 w-5 border-t-2 border-dashed border-primary"
              aria-hidden
            />
            {calorieTarget.toLocaleString()} kcal target
          </span>
        ) : null}
      </div>

      <figure className="m-0">
        <figcaption className="sr-only">
          Average daily calories and protein for each of the last {weeks.length} weeks.
          {latest.kcal != null
            ? ` Most recent logged week: ${Math.round(latest.kcal)} calories and ${Math.round(
                latest.protein ?? 0,
              )} grams of protein per day.`
            : ""}
        </figcaption>
        <ChartContainer config={chartConfig} className="aspect-auto h-56 w-full">
          <ComposedChart data={weeks} margin={{ top: 12, right: 4, left: -8, bottom: 0 }}>
            <CartesianGrid vertical={false} strokeDasharray="3 3" />
            <XAxis
              dataKey="label"
              tickLine={false}
              axisLine={false}
              tickMargin={8}
              interval="preserveStartEnd"
              minTickGap={10}
            />
            <YAxis
              yAxisId="kcal"
              tickLine={false}
              axisLine={false}
              width={40}
              tickFormatter={(value: number) =>
                value >= 1000 ? `${Math.round(value / 100) / 10}k` : `${value}`
              }
            />
            <YAxis yAxisId="protein" orientation="right" hide />
            <ChartTooltip
              cursor={{ fill: "var(--track)", fillOpacity: 0.4 }}
              content={<WeeklyTooltip />}
            />
            {calorieTarget ? (
              <ReferenceLine
                yAxisId="kcal"
                y={calorieTarget}
                stroke="var(--primary)"
                strokeDasharray="4 4"
              />
            ) : null}
            <Bar yAxisId="kcal" dataKey="kcal" radius={[4, 4, 0, 0]} maxBarSize={32} isAnimationActive={false}>
              {weeks.map((w) => (
                <Cell
                  key={w.weekStartKey}
                  fill={
                    w.kcal != null && calorieTarget != null && w.kcal > calorieTarget
                      ? "var(--cal-over)"
                      : "var(--color-kcal)"
                  }
                  fillOpacity={w.partial ? 0.7 : 1}
                />
              ))}
            </Bar>
            <Line
              yAxisId="protein"
              dataKey="protein"
              type="monotone"
              stroke="var(--color-protein)"
              strokeWidth={2.5}
              dot={{ r: 3, fill: "var(--color-protein)", strokeWidth: 0 }}
              activeDot={{ r: 5, fill: "var(--color-protein)", strokeWidth: 0 }}
              isAnimationActive={false}
            />
          </ComposedChart>
        </ChartContainer>
      </figure>
    </Card>
  )
}
