"use client"

import { Fragment, useMemo, useState } from "react"
import { useSearchParams } from "next/navigation"
import { ArrowDown, ChevronDown } from "lucide-react"
import { Card, CardContent, CardDescription, CardFooter, CardHeader } from "@/components/ui/card"
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { cn } from "@/lib/utils"
import { TopFoodDetails } from "@/components/stats/top-food-details"
import { formatFoodNumber, formatPeriodShare, rankFoods, type FoodMetric, type FoodMetricTotals } from "@/components/stats/top-foods-data"
import type { FoodTotals } from "@/components/stats/types"

const LIMIT = 10
const METRIC_PARAM = "foodRank"
const METRICS = [
  { key: "count", control: "Most logged", column: "Logs", criterion: "number of logs" },
  { key: "kcal", control: "Calories", column: "Calories (kcal)", criterion: "calories" },
  { key: "protein", control: "Protein", column: "Protein (g)", criterion: "protein" },
] as const

function MetricCell({ value, metric, active, max }: {
  value: number
  metric: FoodMetric
  active: boolean
  max: number
}) {
  return (
    <td className={cn("px-3 py-2 text-right align-middle tabular-nums md:px-4", active ? "font-semibold" : "hidden text-muted-foreground md:table-cell")}>
      <div className="flex flex-col items-end gap-1">
        {formatFoodNumber(value, metric === "protein")}
        {active ? (
          <span aria-hidden="true" className="h-1 w-16 overflow-hidden rounded-full bg-muted md:w-22">
            <span className="block h-full rounded-full bg-primary" style={{ width: `${max > 0 ? value / max * 100 : 0}%` }} />
          </span>
        ) : null}
      </div>
    </td>
  )
}

export function TopFoodsSection({ foods, totals, rangeLabel, dayHref, onOpenFoodEdit }: {
  foods: FoodTotals[]
  totals: FoodMetricTotals
  rangeLabel: string
  dayHref: (date: Date) => string
  onOpenFoodEdit: (foodId: number) => Promise<void>
}) {
  const searchParams = useSearchParams()
  const requestedMetric = searchParams.get(METRIC_PARAM)
  const metric = METRICS.find(({ key }) => key === requestedMetric)?.key ?? "count"
  const selectedMetric = METRICS.find(({ key }) => key === metric) ?? METRICS[0]
  const [openFoodKey, setOpenFoodKey] = useState<string | null>(null)
  const ranked = useMemo(() => rankFoods(foods, metric, LIMIT), [foods, metric])
  const max = ranked[0]?.[metric] ?? 0

  function changeMetric(value: readonly string[]) {
    const next = METRICS.find(({ key }) => key === value[0])?.key
    if (!next || next === metric) return
    const url = new URL(window.location.href)
    if (next === "count") url.searchParams.delete(METRIC_PARAM)
    else url.searchParams.set(METRIC_PARAM, next)
    setOpenFoodKey(null)
    window.history.pushState(null, "", url)
  }

  return (
    <section id="top-foods" aria-labelledby="top-foods-title" className="scroll-mt-20">
      <Card className="gap-0 border border-border pt-0">
        <CardHeader className="flex flex-col gap-5 px-4 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <div className="flex flex-col gap-1">
            <h2 id="top-foods-title" className="text-balance text-xl font-semibold tracking-tight sm:text-2xl">Top foods</h2>
            <CardDescription>{rangeLabel} <span aria-hidden="true">·</span> Selected period</CardDescription>
          </div>
          {foods.length > 0 ? (
            <dl className="flex divide-x divide-border tabular-nums">
              <div className="flex min-w-25 flex-col gap-0.5 pr-5 sm:pr-6">
                <dt className="text-sm text-muted-foreground">Total calories</dt>
                <dd className="text-xl leading-tight font-semibold tracking-tight">{formatFoodNumber(totals.kcal)} <span className="text-sm font-medium text-muted-foreground">kcal</span></dd>
              </div>
              <div className="flex flex-col gap-0.5 pl-5 sm:pl-6">
                <dt className="text-sm text-muted-foreground">Total protein</dt>
                <dd className="text-xl leading-tight font-semibold tracking-tight">{formatFoodNumber(totals.protein, true)} <span className="text-sm font-medium text-muted-foreground">g</span></dd>
              </div>
            </dl>
          ) : null}
        </CardHeader>
        {foods.length > 0 ? (
          <>
            <CardContent className="px-0">
              <div className="border-y border-border bg-muted/20 px-4 py-3 text-foreground sm:px-6">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                  <span id="top-foods-rank-label" className="text-sm font-medium text-muted-foreground">Rank by</span>
                  <ToggleGroup aria-labelledby="top-foods-rank-label" value={[metric]} onValueChange={changeMetric} spacing={1} className="max-w-full border border-border bg-background p-1 text-foreground">
                    {METRICS.map(({ key, control }) => (
                      <ToggleGroupItem key={key} value={key} className="min-h-9 cursor-pointer px-2 text-sm data-pressed:bg-accent data-pressed:text-accent-foreground sm:px-3">
                        {control}
                      </ToggleGroupItem>
                    ))}
                  </ToggleGroup>
                </div>
              </div>
              <table className="w-full table-fixed border-collapse text-sm" aria-describedby="top-foods-scale">
                <caption className="sr-only">Foods ranked by {selectedMetric.criterion} for {rangeLabel}</caption>
                <colgroup>
                  <col />
                  <col className="w-30 md:w-36" />
                  <col className="w-0 md:w-36" />
                  <col className="w-0 md:w-36" />
                  <col className="w-0 md:w-32" />
                </colgroup>
                <thead className="border-b border-border text-muted-foreground">
                  <tr>
                    <th scope="col" className="py-2.5 pl-4 text-left font-medium sm:pl-6">Food</th>
                    {METRICS.map(({ key, column }) => (
                      <th key={key} scope="col" aria-sort={key === metric ? "descending" : undefined} className={cn("px-3 py-2.5 text-right font-medium md:px-4", key === metric ? "text-accent-foreground" : "hidden md:table-cell")}>
                        <span className="inline-flex items-center justify-end gap-1">
                          {key === metric ? <ArrowDown className="size-3.5 shrink-0" aria-hidden="true" /> : null}
                          {column}
                        </span>
                      </th>
                    ))}
                    <th scope="col" className="hidden py-2.5 pr-6 text-right font-medium md:table-cell">Period share</th>
                  </tr>
                </thead>
                <tbody>
                  {ranked.map((food, index) => {
                    const expanded = openFoodKey === food.key
                    const detailsId = `top-food-details-${index}`
                    return (
                      <Fragment key={food.key}>
                        <tr className={cn("border-b border-border transition-colors hover:bg-muted/45 focus-within:bg-muted/45", expanded && "bg-muted/45")}>
                          <th scope="row" className="px-4 text-left font-medium sm:pl-6">
                            <button
                              type="button"
                              aria-expanded={expanded}
                              aria-controls={expanded ? detailsId : undefined}
                              onClick={() => setOpenFoodKey(expanded ? null : food.key)}
                              className="flex min-h-12 w-full cursor-pointer items-center gap-2 rounded-sm py-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring sm:gap-3"
                            >
                              <span aria-hidden="true" className={cn("flex size-7 shrink-0 items-center justify-center rounded-md bg-muted text-sm font-medium text-muted-foreground tabular-nums", index === 0 && "bg-accent text-accent-foreground")}>{index + 1}</span>
                              <span className="min-w-0 flex-1 break-words leading-snug">{food.name}</span>
                              <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground motion-safe:transition-transform", expanded && "rotate-180 text-accent-foreground")} aria-hidden="true" />
                            </button>
                          </th>
                          {METRICS.map(({ key }) => <MetricCell key={key} value={food[key]} metric={key} active={key === metric} max={max} />)}
                          <td className="hidden py-2 pr-6 text-right text-muted-foreground tabular-nums md:table-cell">{formatPeriodShare(food[metric], totals[metric])}</td>
                        </tr>
                        {expanded ? (
                          <tr className="border-b border-border">
                            <td colSpan={5} id={detailsId}>
                              <TopFoodDetails food={food} metric={metric} totals={totals} dayHref={dayHref} onOpenFoodEdit={onOpenFoodEdit} />
                            </td>
                          </tr>
                        ) : null}
                      </Fragment>
                    )
                  })}
                </tbody>
              </table>
            </CardContent>
            <CardFooter className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t-0 bg-card px-4 py-3 text-sm text-muted-foreground sm:px-6">
              <p id="top-foods-scale">Bars compare with the top-ranked food. Shares are based on the full period.</p>
              <p role="status" className="tabular-nums">Showing {ranked.length} of {formatFoodNumber(foods.length)} {foods.length === 1 ? "food" : "foods"}<span className="sr-only"> ranked by {selectedMetric.criterion}</span></p>
            </CardFooter>
          </>
        ) : (
          <CardContent className="border-t border-border">
            <Empty>
              <EmptyHeader>
                <EmptyTitle>No foods logged in this period</EmptyTitle>
                <EmptyDescription>Choose a different date range to see what you logged.</EmptyDescription>
              </EmptyHeader>
            </Empty>
          </CardContent>
        )}
      </Card>
    </section>
  )
}
