"use client"

import { format, isSameDay } from "date-fns"
import { ChartColumn, ChartLine } from "lucide-react"
import { cn } from "@/lib/utils"
import type { ChartDay, ChartType } from "@/components/stats/types"

type Props = {
  days: ChartDay[]
  today: Date
  rangeLabel: string
  chartType: ChartType
  onChartTypeChange: (value: ChartType) => void
  calTarget: number | null
  proteinTarget: number | null
  calMax: number
  proteinMax: number
  barWidth: string
  dense: boolean
  anyOver: boolean
}

export function StatsChart({
  days,
  today,
  rangeLabel,
  chartType,
  onChartTypeChange,
  calTarget,
  proteinTarget,
  calMax,
  proteinMax,
  barWidth,
  dense,
  anyOver,
}: Props) {
  const loggedDays = days.filter((d) => d.entries > 0 && !d.skipped).length
  const chartSummary = `Daily calories and protein for ${rangeLabel}. ${loggedDays} of ${days.length} days logged${
    calTarget ? `; calorie target ${calTarget.toLocaleString()} kcal` : ""
  }${proteinTarget ? `; protein target ${proteinTarget}g` : ""}.`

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
        <ChartTypeToggle value={chartType} onChange={onChartTypeChange} />
      </div>

      <div className="relative mt-4 h-56 w-full" role="img" aria-label={chartSummary}>
        {calTarget ? (
          <TargetLine frac={calTarget / calMax} colorVar="var(--primary)" label={`${calTarget.toLocaleString()} kcal`} />
        ) : null}
        {proteinTarget ? (
          <TargetLine frac={proteinTarget / proteinMax} colorVar="var(--protein-bar)" label={`${proteinTarget}g protein`} />
        ) : null}
        {chartType === "line" ? (
          <LineSeries
            points={days.map((d) => {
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
            style={{ gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))` }}
          >
            {days.map((d) => {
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

      {/* Text alternative for the chart: the same series as a readable table. */}
      <table className="sr-only">
        <caption>Daily totals for {rangeLabel}</caption>
        <thead>
          <tr>
            <th scope="col">Date</th>
            <th scope="col">Calories (kcal)</th>
            <th scope="col">Protein (g)</th>
          </tr>
        </thead>
        <tbody>
          {days.map((d) => {
            const status = d.skipped ? "Skipped" : d.entries === 0 ? "Not logged" : null
            return (
              <tr key={d.key}>
                <th scope="row">{format(d.date, "EEE, MMM d")}</th>
                <td>{status ?? Math.round(d.kcal)}</td>
                <td>{status ?? Math.round(d.protein)}</td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </>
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
