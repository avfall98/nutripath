import "server-only"
import { addDays, format } from "date-fns"
import { getEntriesInRange, getSkippedDaysInRange } from "@/app/actions/entries"
import { pickAverageDayKeys, loadRollingAverage, type RollingAverage } from "@/lib/rolling-average"
import { weeklyTrendStartKey } from "@/lib/stats-insights"
import { matchPreset, type DateRange, type PresetId } from "@/lib/stats-range"
import type { EntryDTO } from "@/lib/types"

const CHART_LOOKBACK_DAYS = 120

export const ROLLING_PRESET_DAYS: Partial<Record<PresetId, number>> = {
  last7: 7,
  last14: 14,
  last21: 21,
  last28: 28,
}

export type StatsData = {
  entries: EntryDTO[]
  skippedKeys: string[]
  chartStartKey: string
  rolling: RollingAverage | null
  rollingCount: number | null
  /** The server-side "today" the data was computed for; the view renders from this. */
  todayKey: string
}

/**
 * Loads everything the stats view needs for a range in one server pass: entries
 * with enough lookback to backfill skipped days in the chart, the skipped days
 * across the chart and weekly-trends windows, and (for "last N days" presets)
 * the rolling average.
 */
export async function loadStatsData(range: DateRange, today = new Date()): Promise<StatsData> {
  const todayKey = format(today, "yyyy-MM-dd")
  const rangeStartKey = format(range.from, "yyyy-MM-dd")
  const rangeEndKey = format(range.to, "yyyy-MM-dd")
  const preset = matchPreset(range, today)
  const rollingCount = preset ? (ROLLING_PRESET_DAYS[preset] ?? null) : null

  const lookbackStartKey = format(addDays(range.from, -CHART_LOOKBACK_DAYS), "yyyy-MM-dd")
  // Weekly trends reach back fixed weeks from the range end, so load skipped
  // days and entries from whichever window starts earlier.
  const trendsStartKey = weeklyTrendStartKey(rangeEndKey)
  const skippedStartKey = trendsStartKey < lookbackStartKey ? trendsStartKey : lookbackStartKey

  const [skipped, rolling] = await Promise.all([
    getSkippedDaysInRange(skippedStartKey, rangeEndKey),
    rollingCount ? loadRollingAverage(rollingCount, today) : Promise.resolve(null),
  ])
  const skippedSet = new Set(skipped)
  const skippedInRange = skipped.filter((k) => k >= rangeStartKey && k <= rangeEndKey).length

  // The chart reaches further back than the selected range so skipped days (and,
  // for "last N days" presets, the in-progress current day) don't reduce the
  // number of complete days shown.
  let extraStartKey = rangeStartKey
  if (rollingCount) {
    // "Last N days": N complete non-skipped days before today, any skipped days between them, plus today.
    const dayKeys = pickAverageDayKeys(rollingCount, skippedSet, today)
    const oldest = dayKeys[dayKeys.length - 1]
    if (oldest) extraStartKey = oldest
  } else {
    let remaining = skippedInRange
    for (let offset = 1; remaining > 0 && offset <= CHART_LOOKBACK_DAYS; offset++) {
      const key = format(addDays(range.from, -offset), "yyyy-MM-dd")
      extraStartKey = key
      if (!skippedSet.has(key)) remaining--
    }
  }

  const rowsStartKey = trendsStartKey < extraStartKey ? trendsStartKey : extraStartKey
  const entries = await getEntriesInRange(rowsStartKey, rangeEndKey)

  return {
    entries,
    skippedKeys: skipped,
    chartStartKey: extraStartKey,
    rolling,
    rollingCount,
    todayKey,
  }
}
