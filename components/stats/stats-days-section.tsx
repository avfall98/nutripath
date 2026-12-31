"use client"

import Link from "next/link"
import { format, isSameDay } from "date-fns"
import { ChevronRight } from "lucide-react"
import { Card } from "@/components/ui/card"
import { cn } from "@/lib/utils"
import { round } from "@/lib/format"
import { MacroBadges, MacroIcon } from "@/components/dashboard/macro-badges"
import { ProteinScoreBadges } from "@/components/dashboard/protein-score-badges"
import { CalorieDensityBadge } from "@/components/dashboard/calorie-density-badge"
import type { ChartDay } from "@/components/stats/types"

const ROW_GRID = "grid grid-cols-[40px_1fr_120px_112px_60px_60px_132px_20px] items-center gap-x-3"

type Props = {
  days: ChartDay[]
  calTarget: number | null
  proteinTarget: number | null
  today: Date
  dayHref: (date: Date) => string
}

export function StatsDaysSection({ days, calTarget, proteinTarget, today, dayHref }: Props) {
  return (
    <div className="flex flex-col gap-3">
      <h2 className="text-[11px] font-bold uppercase tracking-[.08em] text-faint">Days</h2>

      {/* Desktop table */}
      <div className="hidden flex-col md:flex">
        <div
          className={cn(
            ROW_GRID,
            "border-b border-white/10 px-2 pb-2 text-[10.5px] font-bold uppercase tracking-[.08em] text-faint",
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
          {days.map((d) => {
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
                  <ChevronRight className="size-4 justify-self-end text-faint" aria-hidden />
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
              <li key={d.key} className={cn(ROW_GRID, "rounded-[4px] px-2 py-3 hover:bg-white/[0.08]")}>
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
                <ChevronRight className="size-4 justify-self-end text-faint" aria-hidden />
              </li>
            )
          })}
        </ul>
      </div>

      {/* Mobile stacked list */}
      <Card className="gap-0 border-0 bg-transparent p-0 md:border md:bg-card md:hidden">
        <ul className="flex flex-col">
          {days.map((d) => {
            const empty = d.entries === 0
            const over = calTarget != null && d.kcal > calTarget
            const isToday = isSameDay(d.date, today)
            const fullDay = format(d.date, "EEEE")
            const dateLabel = format(d.date, "MMM d")

            if (d.skipped) {
              return (
                <li key={d.key} className="border-t border-border/60 first:border-t-0">
                  <Link href={dayHref(d.date)} className="flex items-center gap-3 px-5 py-4 opacity-70 transition-colors hover:bg-white/[0.06]">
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
                <Link href={dayHref(d.date)} className="flex items-center gap-3 px-5 py-4 transition-colors hover:bg-white/[0.06]">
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
                      <ChevronRight className="ml-auto size-4 shrink-0 text-faint" aria-hidden />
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
    <div className="flex h-10 shrink-0 items-end gap-1" aria-hidden>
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
