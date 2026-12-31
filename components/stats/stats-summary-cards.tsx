"use client"

import type { ReactNode } from "react"
import { ProteinScoreBadges } from "@/components/dashboard/protein-score-badges"
import { Card } from "@/components/ui/card"
import { cn } from "@/lib/utils"
import type { DayTotals, StatCard } from "@/components/stats/types"

type Props = {
  statCards: StatCard[]
  totals: DayTotals
  /** Rendered inside the mobile combined card, below the stat grid. */
  chart: ReactNode
}

export function StatsSummaryCards({ statCards, totals, chart }: Props) {
  return (
    <>
      {/* Desktop: 4 stat cards */}
      <div className="hidden grid-cols-2 gap-4 md:grid lg:grid-cols-4">
        {statCards.map((s, idx) => (
          <div key={s.label} className="relative rounded-lg bg-card p-5 transition-colors hover:bg-card-hover">
            <p className="text-[11px] font-bold uppercase tracking-[.08em]" style={{ color: s.color }}>
              {s.label}
            </p>
            {idx === 1 && (
              <div className="absolute right-5 top-5">
                <ProteinScoreBadges proteinG={totals.protein} kcal={totals.kcal} size="sm" />
              </div>
            )}
            <div className="mt-2 flex items-baseline gap-1.5">
              <p className="text-3xl font-extrabold tabular-nums leading-none">{s.value}</p>
              {s.unit ? <span className="text-sm font-semibold text-faint">{s.unit}</span> : null}
              <span className="text-sm font-medium text-faint">/ day</span>
              {s.ofTarget != null ? <span className="text-sm font-bold text-primary">{s.ofTarget}%</span> : null}
            </div>
            {s.caption ? <p className="mt-2 text-[14px] text-faint">{s.caption}</p> : null}
          </div>
        ))}
      </div>

      {/* Mobile: combined stats + chart card */}
      <Card className="gap-0 border-0 bg-transparent p-0 md:border md:bg-card md:p-5 md:hidden">
        <div className="grid grid-cols-2 gap-x-4 gap-y-6">
          {statCards.map((s, i) => (
            <div key={s.label} className={cn("flex flex-col", i % 2 === 1 && "border-l border-border pl-4")}>
              <div className="flex items-start justify-between gap-2">
                <p className="text-[11px] font-bold uppercase tracking-[.07em]" style={{ color: s.color }}>
                  {s.label}
                </p>
                {i === 1 && <ProteinScoreBadges proteinG={totals.protein} kcal={totals.kcal} size="sm" />}
              </div>
              <div className="mt-1.5 flex items-baseline gap-1">
                <p className="text-2xl font-extrabold leading-none tabular-nums">{s.value}</p>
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
        <div className="mt-6">{chart}</div>
      </Card>
    </>
  )
}
