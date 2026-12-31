"use client"

import { ChevronLeft, ChevronRight } from "lucide-react"
import { TimeframePicker } from "@/components/stats/timeframe-picker"
import { DEFAULT_PRESET, presetRange, shiftRange, type DateRange } from "@/lib/stats-range"

type Props = {
  eyebrow: string
  range: DateRange
  rangeLabel: string
  today: Date
  isDefaultRange: boolean
  resetLabel: string
  onGoToRange: (next: DateRange) => void
}

export function StatsHeader({ eyebrow, range, rangeLabel, today, isDefaultRange, resetLabel, onGoToRange }: Props) {
  return (
    <header>
      {/* Desktop */}
      <div className="hidden items-start justify-between gap-4 md:flex">
        <div>
          <p className="text-[12px] font-bold uppercase tracking-[0.12em] text-faint">{eyebrow}</p>
          <div className="mt-1 flex items-center gap-3">
            <h1 className="text-3xl font-extrabold tracking-[-0.8px] text-balance">Nutrition Stats</h1>
            {!isDefaultRange ? (
              <button
                type="button"
                onClick={() => onGoToRange(presetRange(DEFAULT_PRESET, today))}
                className="text-sm font-semibold text-primary underline-offset-2 hover:underline"
              >
                {resetLabel}
              </button>
            ) : null}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <TimeframePicker range={range} onChange={onGoToRange} />
          <button
            type="button"
            onClick={() => onGoToRange(shiftRange(range, -1))}
            aria-label="Previous period"
            className="flex size-9 items-center justify-center rounded-full bg-card text-muted-foreground transition-colors hover:bg-card-hover hover:text-foreground"
          >
            <ChevronLeft className="size-4" />
          </button>
          <button
            type="button"
            onClick={() => onGoToRange(shiftRange(range, 1))}
            aria-label="Next period"
            className="flex size-9 items-center justify-center rounded-full bg-card text-muted-foreground transition-colors hover:bg-card-hover hover:text-foreground"
          >
            <ChevronRight className="size-4" />
          </button>
        </div>
      </div>
      {/* Mobile */}
      <div className="flex flex-col gap-4 md:hidden">
        <h1 className="text-[30px] font-extrabold tracking-[-0.8px] text-balance">Nutrition Stats</h1>
        <TimeframePicker range={range} onChange={onGoToRange} className="[&>*]:min-w-0 [&>*]:flex-1 [&>*]:justify-center" />
        <div className="flex items-center justify-between gap-1 rounded-lg bg-card px-2 py-1.5">
          <button
            type="button"
            onClick={() => onGoToRange(shiftRange(range, -1))}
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
                onClick={() => onGoToRange(presetRange(DEFAULT_PRESET, today))}
                className="shrink-0 font-semibold text-primary underline-offset-2 hover:underline"
              >
                Reset
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => onGoToRange(shiftRange(range, 1))}
            aria-label="Next period"
            className="flex size-8 items-center justify-center rounded-full text-muted-foreground transition-colors hover:text-foreground"
          >
            <ChevronRight className="size-4" />
          </button>
        </div>
      </div>
    </header>
  )
}
