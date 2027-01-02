"use client"

import { useMemo, useState, useTransition } from "react"
import { format } from "date-fns"
import { copyEntryToToday, deleteEntry, moveEntry } from "@/app/actions/entries"
import { isStaleServerActionError, reloadForStaleAction } from "@/lib/stale-action"
import type { EntryDTO, FoodSummaryDTO, MealGroupDTO } from "@/lib/types"
import { AddFoodDialog } from "@/components/dashboard/add-food-dialog"
import { EditEntryDialog } from "@/components/dashboard/edit-entry-dialog"
import { EntryPortionPopover } from "@/components/dashboard/entry-portion-popover"
import { TemplatePicker } from "@/components/dashboard/template-picker"
import { scaledServingLabel } from "@/lib/portions"
import { FoodFormDialog } from "@/components/foods/food-form-dialog"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { round } from "@/lib/format"
import { ProteinScoreBadges } from "@/components/dashboard/protein-score-badges"
import { CalorieDensityBadge } from "@/components/dashboard/calorie-density-badge"
import { MacroBadges, MacroIcon } from "@/components/dashboard/macro-badges"
import { cn } from "@/lib/utils"
import { toast } from "sonner"
import { Apple, ArrowRightLeft, Copy, Edit, MoreVertical, Plus, Trash2 } from "lucide-react"

type SectionGroup = { id: number; name: string } // id -1 = unassigned

const KJ_PER_KCAL = 4.184

// Shared grid template so header + rows align vertically.
const ROW_GRID =
  "grid grid-cols-[20px_40px_1fr_auto_32px] items-center gap-x-3 md:grid-cols-[20px_44px_1fr_120px_112px_60px_60px_80px_80px_32px]"

export function MealSection({
  group,
  entries,
  dateKey,
  foods,
  allGroups,
  targetCalories,
  targetProtein,
  onChanged,
}: {
  group: SectionGroup
  entries: EntryDTO[]
  dateKey: string
  foods: FoodSummaryDTO[]
  allGroups: MealGroupDTO[]
  targetCalories: number | null
  targetProtein: number | null
  onChanged: () => void
}) {
  const [addOpen, setAddOpen] = useState(false)
  const [editOpen, setEditOpen] = useState(false)
  const [selectedEntry, setSelectedEntry] = useState<EntryDTO | null>(null)
  const [foodEditOpen, setFoodEditOpen] = useState(false)
  const foodsById = useMemo(() => new Map(foods.map((f) => [f.id, f])), [foods])
  const [tooltipState, setTooltipState] = useState<{ visible: boolean; label: string; percentage: number; x: number; y: number }>({
    visible: false,
    label: "",
    percentage: 0,
    x: 0,
    y: 0,
  })
  const [, startTransition] = useTransition()
  const isReal = group.id !== -1

  const groupCalories = entries.reduce((sum, e) => sum + e.calories * e.quantity, 0)
  const groupCaloriesKcal = round(groupCalories / KJ_PER_KCAL, 0)
  const groupProtein = entries.reduce((sum, e) => sum + e.protein * e.quantity, 0)

  const hasCarbs = entries.some((e) => e.carbs != null)
  const hasFat = entries.some((e) => e.fat != null)
  const groupCarbs = hasCarbs
    ? round(entries.reduce((sum, e) => sum + (e.carbs != null ? e.carbs * e.quantity : 0), 0))
    : null
  const groupFat = hasFat
    ? round(entries.reduce((sum, e) => sum + (e.fat != null ? e.fat * e.quantity : 0), 0))
    : null

  const groupServingSize =
    entries.length > 0
      ? entries
          .map((e) => {
            const food = e.foodId != null ? foodsById.get(e.foodId) : undefined
            const servingSize = food?.servingSize || null
            if (!servingSize) return null
            const match = servingSize.match(/([\d.]+)/)
            if (!match) return null
            const value = Number(match[1])
            return Number.isFinite(value) && value > 0 ? value * e.quantity : null
          })
          .filter((v): v is number => v !== null)
          .reduce((sum, v) => sum + v, 0) || null
      : null

  const groupCaloriesPct =
    targetCalories && targetCalories > 0 ? Math.round((groupCaloriesKcal / targetCalories) * 100) : 0
  const groupProteinPct = targetProtein && targetProtein > 0 ? Math.round((groupProtein / targetProtein) * 100) : 0

  function remove(entry: EntryDTO) {
    startTransition(async () => {
      try {
        await deleteEntry(entry.id)
        toast.success("Item removed.")
        onChanged()
      } catch (err) {
        if (isStaleServerActionError(err) && reloadForStaleAction()) return
        toast.error("Could not remove item.")
      }
    })
  }

  function move(entry: EntryDTO, target: MealGroupDTO) {
    startTransition(async () => {
      try {
        await moveEntry(entry.id, target.id)
        toast.success(`Moved to ${target.name}.`)
        onChanged()
      } catch (err) {
        if (isStaleServerActionError(err) && reloadForStaleAction()) return
        toast.error(`Could not move item to ${target.name}.`)
      }
    })
  }

  function copyToToday(entry: EntryDTO, target: MealGroupDTO) {
    // Compute "today" on the client so it matches the user's local date rather
    // than the server's, which may be in a different timezone.
    const todayKey = format(new Date(), "yyyy-MM-dd")
    startTransition(async () => {
      try {
        await copyEntryToToday(entry.id, target.id, todayKey)
        toast.success(`Copied to today's ${target.name}.`)
        onChanged()
      } catch (err) {
        if (isStaleServerActionError(err) && reloadForStaleAction()) return
        toast.error(`Could not copy item to ${target.name}.`)
      }
    })
  }

  function entryMenu(entry: EntryDTO) {
    const moveTargets = allGroups.filter((g) => g.id !== entry.mealGroupId)
    return (
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button size="icon" variant="ghost" className="size-7 text-muted-foreground" aria-label="Item options" />
          }
        >
          <MoreVertical />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuGroup>
            <DropdownMenuItem
              onClick={() => {
                setSelectedEntry(entry)
                setEditOpen(true)
              }}
            >
              <Edit data-icon="inline-start" />
              Edit entry
            </DropdownMenuItem>
            {moveTargets.length > 0 && (
              <DropdownMenuSub>
                <DropdownMenuSubTrigger>
                  <ArrowRightLeft data-icon="inline-start" />
                  Move to
                </DropdownMenuSubTrigger>
                <DropdownMenuSubContent>
                  {moveTargets.map((g) => (
                    <DropdownMenuItem key={g.id} onClick={() => move(entry, g)}>
                      {g.name}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuSubContent>
              </DropdownMenuSub>
            )}
            {allGroups.length > 0 && (
              <DropdownMenuSub>
                <DropdownMenuSubTrigger>
                  <Copy data-icon="inline-start" />
                  Copy entry
                </DropdownMenuSubTrigger>
                <DropdownMenuSubContent>
                  {allGroups.map((g) => (
                    <DropdownMenuItem key={g.id} onClick={() => copyToToday(entry, g)}>
                      {g.name}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuSubContent>
              </DropdownMenuSub>
            )}
            <DropdownMenuItem variant="destructive" onClick={() => remove(entry)}>
              <Trash2 data-icon="inline-start" />
              Remove
            </DropdownMenuItem>
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    )
  }

  function thumb(food: FoodSummaryDTO | null | undefined) {
    return food?.imageUrl ? (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={food.imageUrl || "/placeholder.svg"} alt="" className="size-10 shrink-0 rounded-[4px] object-cover" />
    ) : (
      <span className="flex size-10 shrink-0 items-center justify-center rounded-[4px] bg-track text-faint">
        <Apple className="size-4" />
      </span>
    )
  }

  return (
    <section className={cn("flex flex-col gap-2 rounded-lg md:rounded-lg bg-transparent md:bg-transparent", entries.length === 0 && "border-t border-white/10 pt-4")}>
      {/* Header: name + (mobile-only) summary + meal score pills */}
      <div className={cn("flex flex-col gap-2", entries.length === 0 && "md:border-none border-b border-white/5 pb-8")}>
        <div className="relative flex items-center justify-between gap-2">
          <h3
            className={cn(
              "text-lg font-extrabold tracking-[-0.3px]",
              entries.length === 0 && "text-muted-foreground",
            )}
          >
            {group.name}
          </h3>
          {isReal ? (
            <TemplatePicker
              group={{ id: group.id, name: group.name }}
              dateKey={dateKey}
              canSaveTemplate={entries.some((e) => e.foodId != null)}
              onAdded={onChanged}
            />
          ) : null}
          {isReal && entries.length === 0 && (
            <>
              <button
                type="button"
                onClick={() => setAddOpen(true)}
                aria-label="Add food"
                className="absolute left-1/2 top-1/2 flex size-9 -translate-x-1/2 -translate-y-1/2 shrink-0 items-center justify-center rounded-full border border-dashed border-white/15 text-muted-foreground transition-colors hover:border-primary hover:text-primary md:hidden"
              >
                <Plus className="size-4" />
              </button>
              <button
                type="button"
                onClick={() => setAddOpen(true)}
                aria-label="Add food"
                className="absolute left-1/2 top-1/2 hidden size-8 shrink-0 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-white/40 text-white/80 transition-colors hover:border-primary hover:text-primary md:flex mt-4"
              >
                <Plus className="size-4" />
              </button>
            </>
          )}
        </div>
        {entries.length > 0 ? (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 md:hidden">
            {/* Macro badges + score badges share one line, wrapping when narrow */}
            <MacroBadges
              kcal={groupCaloriesKcal}
              kcalPct={targetCalories ? groupCaloriesPct : null}
              protein={groupProtein}
              proteinPct={targetProtein ? groupProteinPct : null}
              carbs={groupCarbs}
              fat={groupFat}
            />
            <div className="flex shrink-0 items-center gap-1.5">
{groupServingSize ? (
  <CalorieDensityBadge kcal={groupCaloriesKcal} servingSize={`${groupServingSize}g`} />
  ) : null}
  <ProteinScoreBadges proteinG={groupProtein} kcal={groupCaloriesKcal} />
  </div>
          </div>
        ) : (
          <span className="text-[13px] text-faint">Nothing logged yet</span>
        )}
      </div>

      {/* Desktop column header */}
      {entries.length > 0 && (
        <div
          className={cn(
            ROW_GRID,
            "hidden border-b border-white/10 px-2 pb-2 text-[10.5px] font-bold uppercase tracking-[.08em] text-faint md:grid",
          )}
        >
          <span className="text-right">#</span>
          <span />
          <span>Food</span>
          <span>Kcal</span>
          <span>Protein</span>
          <span>Carbs</span>
          <span>Fat</span>
          <span className="text-right">Kcal score</span>
          <span className="text-right">P score</span>
          <span />
        </div>
      )}

      {/* Desktop totals row */}
      {entries.length > 0 && (
        <div
          className={cn(
            ROW_GRID,
            "hidden rounded-[4px] border-b border-white/10 bg-white/[0.04] px-2 py-2.5 md:grid",
          )}
        >
          <span />
          <span />
          <div className="flex flex-col gap-2">
            {/* Kcal progress bar */}
            <div
              className="relative cursor-help"
              onMouseEnter={(e) => {
                const rect = e.currentTarget.getBoundingClientRect()
                setTooltipState({
                  visible: true,
                  label: "Kcal",
                  percentage: groupCaloriesPct,
                  x: rect.left,
                  y: rect.top - 8,
                })
              }}
              onMouseLeave={() => setTooltipState({ ...tooltipState, visible: false })}
              onClick={(e) => {
                const rect = e.currentTarget.getBoundingClientRect()
                setTooltipState({
                  visible: !tooltipState.visible,
                  label: "Kcal",
                  percentage: groupCaloriesPct,
                  x: rect.left,
                  y: rect.top - 8,
                })
              }}
            >
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-track">
                <div
                  style={{
                    width: `${Math.min(groupCaloriesPct, 100)}%`,
                    backgroundColor: "var(--primary)",
                  }}
                  className="h-full rounded-full transition-all"
                />
              </div>
            </div>
            {/* Protein progress bar */}
            <div
              className="relative cursor-help"
              onMouseEnter={(e) => {
                const rect = e.currentTarget.getBoundingClientRect()
                setTooltipState({
                  visible: true,
                  label: "Protein",
                  percentage: groupProteinPct,
                  x: rect.left,
                  y: rect.top - 8,
                })
              }}
              onMouseLeave={() => setTooltipState({ ...tooltipState, visible: false })}
              onClick={(e) => {
                const rect = e.currentTarget.getBoundingClientRect()
                setTooltipState({
                  visible: !tooltipState.visible,
                  label: "Protein",
                  percentage: groupProteinPct,
                  x: rect.left,
                  y: rect.top - 8,
                })
              }}
            >
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-track">
                <div
                  style={{
                    width: `${Math.min(groupProteinPct, 100)}%`,
                    backgroundColor: "var(--protein-bar)",
                  }}
                  className="h-full rounded-full transition-all"
                />
              </div>
            </div>
          </div>
          <span className="flex items-center gap-1.5 text-[13px] font-bold tabular-nums">
            <MacroIcon macro="calories" />
            {groupCaloriesKcal}
            {targetCalories ? <span className="font-normal text-faint">({groupCaloriesPct}%)</span> : null}
          </span>
          <span className="flex items-center gap-1.5 text-[13px] font-bold tabular-nums">
            <MacroIcon macro="protein" />
            {round(groupProtein)}
            {targetProtein ? <span className="font-normal text-faint">({groupProteinPct}%)</span> : null}
          </span>
          <span className="flex items-center gap-1.5 text-[13px] font-bold tabular-nums">
            <MacroIcon macro="carbs" />
            {groupCarbs ?? "—"}
          </span>
          <span className="flex items-center gap-1.5 text-[13px] font-bold tabular-nums">
            <MacroIcon macro="fat" />
            {groupFat ?? "—"}
          </span>
          <div className="flex items-center justify-end">
            {groupServingSize ? (
              <CalorieDensityBadge kcal={groupCaloriesKcal} servingSize={`${groupServingSize}g`} />
            ) : null}
          </div>
          <div className="flex items-center justify-end">
            <ProteinScoreBadges proteinG={groupProtein} kcal={groupCaloriesKcal} />
          </div>
          <span />
        </div>
      )}

      {/* Rows */}
      {entries.length > 0 && (
        <ul className="flex flex-col">
          {entries.map((entry, i) => {
            const food = entry.foodId != null ? foodsById.get(entry.foodId) ?? null : null
            const entryCalories = round((entry.calories * entry.quantity) / KJ_PER_KCAL, 0)
            const entryProtein = round(entry.protein * entry.quantity)
            const entryCarbs = entry.carbs != null ? round(entry.carbs * entry.quantity) : null
            const entryFat = entry.fat != null ? round(entry.fat * entry.quantity) : null
            const entryCaloriesPct =
              targetCalories && targetCalories > 0 ? Math.round((entryCalories / targetCalories) * 100) : 0
            const entryProteinPct =
              targetProtein && targetProtein > 0 ? Math.round((entryProtein / targetProtein) * 100) : 0
            const servingSize = food?.servingSize || entry.servingSize || null
            const scaledServing = scaledServingLabel(entry.quantity, servingSize)
            return (
              <li key={entry.id}>
                {/* Desktop table row */}
                <div className={cn(ROW_GRID, "hidden rounded-[4px] px-2 py-2.5 hover:bg-white/[0.08] md:grid")}>
                  <span className="text-right text-[13px] tabular-nums text-faint">{i + 1}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedEntry(entry)
                      setEditOpen(true)
                    }}
                    className="flex items-center justify-center rounded-[4px] transition-opacity hover:opacity-80"
                  >
                    {thumb(food)}
                  </button>
                  <div className="min-w-0 text-left">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedEntry(entry)
                        setEditOpen(true)
                      }}
                      className="block max-w-full truncate text-[14px] font-semibold leading-tight transition-opacity hover:opacity-80"
                    >
                      {food?.name || entry.name}
                    </button>
                    <div className="flex flex-wrap items-center gap-x-1 text-[11.5px] text-faint">
                      <EntryPortionPopover entry={entry} servingSize={servingSize} onSaved={onChanged} />
                      {scaledServing ? <span>{" − "}{scaledServing}</span> : null}
                    </div>
                  </div>
                  <span className="flex items-center gap-1.5 text-[13px] font-bold tabular-nums">
                    <MacroIcon macro="calories" />
                    {entryCalories}
                    {targetCalories ? <span className="font-normal text-faint">({entryCaloriesPct}%)</span> : null}
                  </span>
                  <span className="flex items-center gap-1.5 text-[13px] font-bold tabular-nums">
                    <MacroIcon macro="protein" />
                    {entryProtein}
                    {targetProtein ? <span className="font-normal text-faint">({entryProteinPct}%)</span> : null}
                  </span>
                  <span className="flex items-center gap-1.5 text-[13px] font-bold tabular-nums">
                    <MacroIcon macro="carbs" />
                    {entryCarbs ?? "—"}
                  </span>
                  <span className="flex items-center gap-1.5 text-[13px] font-bold tabular-nums">
                    <MacroIcon macro="fat" />
                    {entryFat ?? "—"}
                  </span>
                  <div className="flex items-center justify-end">
                    <CalorieDensityBadge kcal={round(entry.calories / KJ_PER_KCAL)} servingSize={food?.servingSize || entry.servingSize || null} />
                  </div>
                  <div className="flex items-center justify-end">
                    <ProteinScoreBadges proteinG={entry.protein} kcal={entry.calories / KJ_PER_KCAL} />
                  </div>
                  <div className="flex justify-end">{entryMenu(entry)}</div>
                </div>

                {/* Mobile stacked row */}
                <div className="flex flex-col gap-2 border-t border-border py-3 first:border-t-0 md:hidden">
                  {/* Row 1: Thumbnail + Name/Quantity + Menu */}
                  <div className="flex items-start gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedEntry(entry)
                        setEditOpen(true)
                      }}
                      className="flex size-10 shrink-0 rounded-[4px] transition-opacity hover:opacity-80"
                    >
                      {thumb(food)}
                    </button>
                    <div className="min-w-0 flex-1 text-left">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedEntry(entry)
                          setEditOpen(true)
                        }}
                        className="block max-w-full truncate text-[13.5px] font-semibold leading-tight transition-opacity hover:opacity-80"
                      >
                        {food?.name || entry.name}
                      </button>
                      <div className="flex flex-wrap items-center gap-x-1 text-[11.5px] font-normal text-faint">
                        <EntryPortionPopover entry={entry} servingSize={servingSize} onSaved={onChanged} />
                        {scaledServing ? <span>{" − "}{scaledServing}</span> : null}
                      </div>
                    </div>
                    <div className="-mt-1 -mr-1">{entryMenu(entry)}</div>
                  </div>
                  
                  {/* Row 2: Nutrition stats + score badges, wrapping when narrow */}
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                    <MacroBadges
                      kcal={entryCalories}
                      kcalPct={targetCalories ? entryCaloriesPct : null}
                      protein={entryProtein}
                      proteinPct={targetProtein ? entryProteinPct : null}
                      carbs={entryCarbs}
                      fat={entryFat}
                    />
                    <div className="flex shrink-0 items-center gap-1.5">
                      <CalorieDensityBadge kcal={round(entry.calories / KJ_PER_KCAL)} servingSize={food?.servingSize || entry.servingSize || null} />
                      <ProteinScoreBadges proteinG={entry.protein} kcal={entry.calories / KJ_PER_KCAL} />
                    </div>
                  </div>
  </div>
  </li>
            )
          })}
        </ul>
      )}

      {/* Desktop add-food button centered at bottom of table */}
      {isReal && entries.length > 0 && (
        <div className="hidden justify-center border-t border-white/10 pt-2 md:flex">
          <button
            type="button"
            onClick={() => setAddOpen(true)}
            aria-label="Add food"
            className="flex size-8 items-center justify-center rounded-full border border-white/63 text-white/63 transition-colors hover:border-primary hover:text-primary"
          >
            <Plus className="size-4" />
          </button>
        </div>
      )}

      {/* Mobile add-food dashed pill (shown only when entries exist) */}
      {isReal && entries.length > 0 && (
        <div className="md:hidden mt-1 border-t border-border pt-3">
          <button
            type="button"
            onClick={() => setAddOpen(true)}
            aria-label="Add food"
            className="mx-auto flex size-9 items-center justify-center rounded-full border border-dashed border-white/15 text-muted-foreground transition-colors hover:border-primary hover:text-primary"
          >
            <Plus className="size-4" />
          </button>
        </div>
      )}
      {!isReal && entries.length === 0 && <p className="py-2 text-[13px] text-faint">Items whose meal group was removed.</p>}

      {isReal && (
        <>
          <AddFoodDialog
            open={addOpen}
            onOpenChange={setAddOpen}
            group={{ id: group.id, name: group.name, sortOrder: 0 }}
            dateKey={dateKey}
            foods={foods}
            targetCalories={targetCalories}
            targetProtein={targetProtein}
            onAdded={onChanged}
          />
          {selectedEntry && (
            <EditEntryDialog
              open={editOpen}
              onOpenChange={setEditOpen}
              entry={selectedEntry}
              foods={foods}
              onUpdated={onChanged}
            />
          )}
        </>
      )}

      <FoodFormDialog
        open={foodEditOpen}
        onOpenChange={setFoodEditOpen}
        food={null}
        onSaved={onChanged}
      />

      {/* Tooltip popup */}
      {tooltipState.visible && (
        <div
          style={{
            position: "fixed",
            left: `${tooltipState.x}px`,
            top: `${tooltipState.y}px`,
            transform: "translateY(-100%)",
            zIndex: 50,
          }}
          className="pointer-events-none whitespace-nowrap rounded-md bg-foreground px-2.5 py-1.5 text-xs font-medium text-background shadow-lg"
        >
          <span>{tooltipState.label}</span>
          <span className="ml-2 font-semibold">{tooltipState.percentage}%</span>
        </div>
      )}
    </section>
  )
}
