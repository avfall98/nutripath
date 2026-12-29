"use client"

import { Card } from "@/components/ui/card"
import { MacroIcon } from "@/components/dashboard/macro-badges"
import { computeMacroBreakdown, type DayTotals, type MacroKey } from "@/lib/stats-insights"

const MACRO_COLORS: Record<MacroKey, string> = {
  protein: "var(--macro-protein)",
  carbs: "var(--macro-carbs)",
  fat: "var(--macro-fat)",
}

export function MacroBreakdown({
  avg,
  proteinTarget,
}: {
  avg: DayTotals
  proteinTarget: number | null
}) {
  const { slices, macroKcal } = computeMacroBreakdown(avg)

  if (macroKcal <= 0) {
    return (
      <Card className="p-5 md:p-6">
        <p className="text-sm text-muted-foreground">
          Log some food in this period to see how your calories split across protein, carbs and fat.
        </p>
      </Card>
    )
  }

  return (
    <Card className="gap-5 p-5 md:p-6">
      <div>
        <div
          className="flex h-2.5 w-full gap-px overflow-hidden rounded-full bg-track"
          role="img"
          aria-label={`Calorie share: ${slices
            .map((s) => `${s.label} ${s.pct}%`)
            .join(", ")}`}
        >
          {slices.map((s) =>
            s.kcal > 0 ? (
              <span
                key={s.key}
                className="h-full first:rounded-l-full last:rounded-r-full"
                style={{ flexGrow: s.kcal, flexBasis: 0, backgroundColor: MACRO_COLORS[s.key] }}
              />
            ) : null,
          )}
        </div>
        <p className="mt-3 text-sm text-muted-foreground">
          Share of an average day&apos;s {Math.round(avg.kcal).toLocaleString()} kcal, using 4 kcal/g
          for protein and carbs and 9 kcal/g for fat.
        </p>
      </div>

      <ul className="grid gap-3 sm:grid-cols-3">
        {slices.map((s) => {
          const targetPct =
            s.key === "protein" && proteinTarget && proteinTarget > 0
              ? Math.round((s.grams / proteinTarget) * 100)
              : null
          return (
            <li key={s.key} className="rounded-lg bg-inset p-4">
              <div className="flex items-center justify-between gap-2">
                <span
                  className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[.08em]"
                  style={{ color: MACRO_COLORS[s.key] }}
                >
                  <MacroIcon macro={s.key} />
                  {s.label}
                </span>
                <span className="text-sm font-extrabold tabular-nums">{s.pct}%</span>
              </div>
              <p className="mt-2.5 flex items-baseline gap-1.5">
                <span className="text-2xl font-extrabold leading-none tabular-nums">
                  {Math.round(s.grams).toLocaleString()}
                </span>
                <span className="text-sm font-semibold text-faint">g / day</span>
              </p>
              <p className="mt-1.5 text-xs text-faint">
                {Math.round(s.kcal).toLocaleString()} kcal / day
                {targetPct != null ? ` · ${targetPct}% of ${proteinTarget}g target` : ""}
              </p>
            </li>
          )
        })}
      </ul>
    </Card>
  )
}
