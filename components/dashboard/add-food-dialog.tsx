"use client"

import { useMemo, useState, useTransition, useEffect } from "react"
import useSWR, { mutate as mutateCache } from "swr"
import { addEntryFromFood, addQuickEntry, addEntriesFromMeal, deleteEntries } from "@/app/actions/entries"
import type { EntryDTO, FoodDTO, FoodSummaryDTO, MealDTO, MealGroupDTO } from "@/lib/types"
import { fetchJson } from "@/lib/api-client"
import { mealTotals, ingredientNutrition } from "@/lib/meals"
import { ProteinScoreBadges } from "@/components/dashboard/protein-score-badges"
import { CalorieDensityBadge } from "@/components/dashboard/calorie-density-badge"
import { MacroBadges, MacroIcon } from "@/components/dashboard/macro-badges"
import { ServingsStepper } from "@/components/dashboard/servings-stepper"
import { ServingPresets } from "@/components/dashboard/portion-inputs"
import { FoodDetailDialog } from "@/components/dashboard/food-detail-dialog"
import { servingsFromWeight } from "@/lib/portions"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"
import { cn } from "@/lib/utils"
import { toast } from "sonner"
import { ChevronRight, Clock, Loader2, Plus, Search, Soup, Star, UtensilsCrossed } from "lucide-react"

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  group: MealGroupDTO
  dateKey: string
  foods: FoodSummaryDTO[]
  targetCalories?: number | null
  targetProtein?: number | null
  onAdded: () => void
}

type QuantityMode = "servings" | "weight"
type TabKey = "all" | "recent" | "favourites" | "meals" | "quick"
const TAB_KEYS: TabKey[] = ["all", "favourites", "recent", "meals", "quick"]
type ServingUnit = "g" | "ml"

const KJ_PER_KCAL = 4.184

const ROW_GRID = "grid grid-cols-[28px_44px_1fr_100px_92px_52px_52px_72px_72px] items-center gap-x-3"
const MEAL_ROW_GRID = "grid grid-cols-[28px_44px_1fr_100px_92px_52px_52px_72px_72px_32px] items-center gap-x-3"

// Matches the input style used on the "Add a food" (library) form for visual consistency.
const fieldInput =
  "h-11 rounded-md border-0 bg-inset px-3.5 text-sm shadow-none placeholder:text-faint focus-visible:ring-2 focus-visible:ring-ring/40"
const fieldLabelClass = "text-sm font-semibold text-foreground"

export function AddFoodDialog({
  open,
  onOpenChange,
  group,
  dateKey,
  foods,
  targetCalories,
  targetProtein,
  onAdded,
}: Props) {
  const [pending, startTransition] = useTransition()
  const [tab, setTab] = useState<TabKey>(() => {
    if (typeof window !== "undefined") {
      const saved = sessionStorage.getItem("addFoodDialog_selectedTab")
      if (saved && TAB_KEYS.includes(saved as TabKey)) return saved as TabKey
    }
    return "all"
  })
  const [query, setQuery] = useState("")
  const [qtyMode, setQtyMode] = useState<QuantityMode>("servings")

  // Save tab selection to sessionStorage whenever it changes
  useEffect(() => {
    sessionStorage.setItem("addFoodDialog_selectedTab", tab)
  }, [tab])
  const [servings, setServings] = useState("1")
  const [weight, setWeight] = useState("")
  const [quick, setQuick] = useState({ name: "", calories: "", protein: "", carbs: "", fat: "", servingSize: "", servingUnitCustom: "g" as ServingUnit, quantity: "1" })
  const [quickQtyMode, setQuickQtyMode] = useState<QuantityMode>("servings")
  const [quickWeight, setQuickWeight] = useState("")
  const [showNutrition, setShowNutrition] = useState(false)
  const [detailFood, setDetailFood] = useState<FoodDTO | null>(null)
  const [expandedMeal, setExpandedMeal] = useState<number | null>(null)
  // Tracks which specific food/meal row is currently being added, so only
  // that row's add button shows a spinner instead of disabling every row.
  const [addingKey, setAddingKey] = useState<string | null>(null)
  // Most recent quick-add while the dialog is open, so it can be undone in place.
  const [lastAdded, setLastAdded] = useState<{ ids: number[]; label: string } | null>(null)

  const [prevOpen, setPrevOpen] = useState(open)
  if (prevOpen !== open) {
    setPrevOpen(open)
    if (!open) setLastAdded(null)
  }

  const normalizedQuery = query.trim().toLowerCase()

  function matchesQuery(food: FoodSummaryDTO) {
    if (!normalizedQuery) return true
    return (
      food.name.toLowerCase().includes(normalizedQuery) ||
      (food.brand ?? "").toLowerCase().includes(normalizedQuery)
    )
  }

  // One search term drives every tab; the tab only narrows the pool being searched.
  const filtered = useMemo(
    () => foods.filter(matchesQuery),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [foods, normalizedQuery],
  )
  const filteredFavourites = useMemo(() => filtered.filter((f) => f.favourite), [filtered])

  // Recent foods and meals are loaded lazily, only for the tabs that need them.
  const { data: recentFoods, isLoading: recentLoading } = useSWR(
    open && tab === "recent" ? ["recent-foods", dateKey] : null,
    () => fetchJson<FoodDTO[]>("/api/foods/recent?limit=100"),
  )
  const { data: allMeals, isLoading: mealsLoading } = useSWR(
    open && (tab === "all" || tab === "meals") ? ["meals"] : null,
    () => fetchJson<MealDTO[]>("/api/meals"),
  )

  async function openFoodDetails(foodId: number) {
    try {
      const food = await fetchJson<FoodDTO>(`/api/foods/${foodId}`)
      setDetailFood(food)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not load food details.")
    }
  }

  const filteredRecent = useMemo(
    () => (recentFoods ?? []).filter(matchesQuery),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [recentFoods, normalizedQuery],
  )

  const filteredMeals = useMemo(() => {
    const list = allMeals ?? []
    if (!normalizedQuery) return list
    return list.filter((m) => m.name.toLowerCase().includes(normalizedQuery))
  }, [allMeals, normalizedQuery])

  function addMeal(meal: MealDTO) {
    if (qtyMode === "weight") {
      toast.error("Templates can only be added by servings. Switch to Servings to add this template.")
      return
    }
    const qty = num(servings, 1) || 1
    const key = `meal-${meal.id}`
    setAddingKey(key)
    startTransition(async () => {
      try {
        const ids = await addEntriesFromMeal({
          dateKey,
          mealId: meal.id,
          mealGroupId: group.id,
          mealQuantity: qty,
        })
        setLastAdded({ ids, label: meal.name })
        toast.success(`Added ${meal.name} to ${group.name}.`)
        onAdded()
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Could not add template.")
      } finally {
        setAddingKey((k) => (k === key ? null : k))
      }
    })
  }

  function num(v: string, fallback = 0): number {
    const n = Number(v)
    return Number.isFinite(n) && v.trim() !== "" ? n : fallback
  }

  function addFromLibrary(food: FoodSummaryDTO) {
    let quantity = 1

    if (qtyMode === "servings") {
      quantity = num(servings, 1) || 1
    } else {
      const converted = servingsFromWeight(num(weight, 0), food.servingSize)
      if (converted == null) {
        toast.error(
          food.servingSize
            ? "Enter a weight greater than zero."
            : "This food has no serving size defined, so it can only be added by servings.",
        )
        return
      }
      quantity = converted
    }

    const key = `food-${food.id}`
    setAddingKey(key)
    startTransition(async () => {
      try {
        const entryId = await addEntryFromFood({
          dateKey,
          foodId: food.id,
          mealGroupId: group.id,
          quantity,
        })
        setLastAdded({ ids: [entryId], label: food.name })
        toast.success(`Added ${food.name} to ${group.name}.`)
        onAdded()
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Could not add food.")
      } finally {
        setAddingKey((k) => (k === key ? null : k))
      }
    })
  }

  function submitQuick(e: React.FormEvent) {
    e.preventDefault()
    if (!quick.name.trim()) {
      toast.error("Enter a name for the item.")
      return
    }

    let quantity = 1
    if (quickQtyMode === "servings") {
      quantity = num(quick.quantity, 1) || 1
    } else {
      const weightValue = num(quickWeight, 0)
      const servingSizeValue = num(quick.servingSize, 0)
      if (weightValue <= 0 || servingSizeValue <= 0) {
        toast.error("Enter a weight and a serving size to calculate the quantity.")
        return
      }
      quantity = weightValue / servingSizeValue
    }

    const quickName = quick.name.trim()
    startTransition(async () => {
      try {
        const entryId = await addQuickEntry({
          dateKey,
          mealGroupId: group.id,
          name: quickName,
          // The input is entered in kcal, but entries are stored in kJ.
          calories: num(quick.calories) * KJ_PER_KCAL,
          protein: num(quick.protein),
          carbs: quick.carbs.trim() === "" ? null : num(quick.carbs),
          fat: quick.fat.trim() === "" ? null : num(quick.fat),
          quantity,
          servingSize: quick.servingSize.trim() === "" ? null : `${quick.servingSize.trim()}${quick.servingUnitCustom}`,
        })
        toast.success(`Added ${quickName} to ${group.name}.`, {
          action: {
            label: "Undo",
            onClick: () => {
              void deleteEntries([entryId])
                .then(() => onAdded())
                .catch(() => toast.error("Could not undo."))
            },
          },
        })
        setQuick({ name: "", calories: "", protein: "", carbs: "", fat: "", servingSize: "", servingUnitCustom: "g", quantity: "1" })
        setQuickQtyMode("servings")
        setQuickWeight("")
        onAdded()
        onOpenChange(false)
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Could not add item.")
      }
    })
  }

  function undoLastAdded() {
    if (!lastAdded || addingKey === "undo") return
    const { ids, label } = lastAdded
    setAddingKey("undo")
    startTransition(async () => {
      try {
        await deleteEntries(ids)
        // Drop the removed rows from the visible day immediately, then refetch.
        await mutateCache(
          (key) => Array.isArray(key) && key[0] === "entries",
          (current: EntryDTO[] | undefined) => current?.filter((entry) => !ids.includes(entry.id)),
          { revalidate: false },
        )
        setLastAdded(null)
        toast.success(`Removed ${label}.`)
        onAdded()
      } catch {
        toast.error("Could not undo.")
      } finally {
        setAddingKey((k) => (k === "undo" ? null : k))
      }
    })
  }

  function renderQuantityControls(servingsOnly = false) {
    const mode: QuantityMode = servingsOnly ? "servings" : qtyMode
    return (
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-3">
          {mode === "servings" ? (
            <ServingsStepper value={servings} onChange={setServings} step={0.5} />
          ) : (
            <Input
              type="number"
              inputMode="decimal"
              min={0}
              step="any"
              aria-label="Weight in grams or millilitres"
              value={weight}
              onChange={(e) => setWeight(e.target.value)}
              className="h-11 w-24 rounded-full text-center"
              placeholder="g/ml"
            />
          )}
          <div className={cn("shrink-0 items-center rounded-full bg-inset p-1", servingsOnly ? "hidden" : "flex")}>
            {(["servings", "weight"] as QuantityMode[]).map((option) => {
              const active = qtyMode === option
              const label = option === "servings" ? "Servings" : "g/ml"
              return (
                <button
                  key={option}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setQtyMode(option)}
                  className={cn(
                    "rounded-full px-4 py-2 text-[13px] font-bold transition-colors",
                    active ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-white",
                  )}
                >
                  {label}
                </button>
              )
            })}
          </div>
        </div>
        {mode === "servings" ? (
          <ServingPresets value={servings} onChange={setServings} />
        ) : (
          <p className="max-w-[17rem] text-[11.5px] text-faint">
            Enter grams or ml — converted using each food&apos;s serving size.
          </p>
        )}
      </div>
    )
  }

  function renderFoodList(list: FoodSummaryDTO[]) {
    return (
      <>
        {/* Desktop table */}
        <div className="hidden flex-col md:flex">
          <div
            className={cn(
              ROW_GRID,
              "border-b border-white/10 px-2 pb-2 text-[10.5px] font-bold uppercase tracking-[.08em] text-faint",
            )}
          >
            <span className="text-right"></span>
            <span />
            <span>Food</span>
            <span>Kcal</span>
            <span>Protein</span>
            <span>Carbs</span>
            <span>Fat</span>
            <span className="text-right">Kcal score</span>
            <span className="text-right">P score</span>
          </div>
          <ul className="mt-1 flex flex-col">
            {list.map((food) => {
              const caloriesKcal = Math.round(food.calories / KJ_PER_KCAL)
              const caloriesPct = targetCalories ? Math.round((caloriesKcal / targetCalories) * 100) : 0
              const proteinPct = targetProtein ? Math.round((food.protein / targetProtein) * 100) : 0
              const isAdding = addingKey === `food-${food.id}`
              return (
                <li key={food.id} className={cn(ROW_GRID, "group rounded-[4px] px-2 py-2.5 hover:bg-white/[0.08]")}>
                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={isAdding}
                      onClick={() => addFromLibrary(food)}
                      aria-label={`Add ${food.name}`}
                      className="flex size-7 shrink-0 items-center justify-center rounded-full border border-white/15 text-muted-foreground transition-colors hover:border-primary hover:text-primary disabled:cursor-default"
                    >
                      {isAdding ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => void openFoodDetails(food.id)}
                    aria-label={`View details for ${food.name}`}
                    className="size-11 shrink-0 overflow-hidden rounded-[4px] bg-track transition-opacity hover:opacity-80"
                  >
                    {food.imageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={food.imageUrl || "/placeholder.svg"} alt="" className="size-full object-cover" />
                    ) : (
                      <span className="flex size-full items-center justify-center text-faint">
                        <UtensilsCrossed className="size-4" />
                      </span>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => void openFoodDetails(food.id)}
                    className="min-w-0 text-left transition-opacity hover:opacity-80"
                  >
                    <p className="max-w-full truncate text-[14px] font-semibold leading-tight">{food.name}</p>
                    {(food.brand || food.servingSize || food.servingsPack || food.packSize) && (
                      <p className="truncate text-[11.5px] text-faint">
                        {food.servingsPack && food.servingSize && food.packSize
                          ? `${food.servingsPack} x ${food.servingSize} servings / ${food.packSize}`
                          : food.brand && food.servingSize
                          ? `${food.brand} · ${food.servingSize}`
                          : food.brand || food.servingSize || ""}
                      </p>
                    )}
                  </button>
                  <span className="flex items-center gap-1.5 text-[13px] font-bold tabular-nums">
                    <MacroIcon macro="calories" />
                    {caloriesKcal}
                    {targetCalories ? <span className="font-normal text-faint">({caloriesPct}%)</span> : null}
                  </span>
                  <span className="flex items-center gap-1.5 text-[13px] font-bold tabular-nums">
                    <MacroIcon macro="protein" />
                    {Math.round(food.protein)}
                    {targetProtein ? <span className="font-normal text-faint">({proteinPct}%)</span> : null}
                  </span>
                  <span className="flex items-center gap-1.5 text-[13px] font-bold tabular-nums">
                    <MacroIcon macro="carbs" />
                    {food.carbs != null ? Math.round(food.carbs) : "—"}
                  </span>
                  <span className="flex items-center gap-1.5 text-[13px] font-bold tabular-nums">
                    <MacroIcon macro="fat" />
                    {food.fat != null ? Math.round(food.fat) : "—"}
                  </span>
                  <div className="flex items-center justify-end">
                    <CalorieDensityBadge kcal={caloriesKcal} servingSize={food.servingSize} />
                  </div>
                  <div className="flex items-center justify-end">
                    <ProteinScoreBadges proteinG={food.protein} kcal={caloriesKcal} />
                  </div>
                </li>
              )
            })}
          </ul>
          <p className="mt-3 pb-1 text-center text-[11.5px] text-faint">
            Showing {list.length} {list.length === 1 ? "food" : "foods"}
          </p>
        </div>

        {/* Mobile stacked cards */}
        <div className="flex flex-col md:hidden gap-2">
          {/* Nutrition toggle - mobile only */}
          <div className="flex items-center gap-2 px-2 py-1">
            <label htmlFor="show-nutrition" className="text-sm font-medium text-foreground cursor-pointer">
              Show nutrition details
            </label>
            <input
              id="show-nutrition"
              type="checkbox"
              checked={showNutrition}
              onChange={(e) => setShowNutrition(e.target.checked)}
              className="w-4 h-4 rounded cursor-pointer"
            />
          </div>
          <ul className="flex flex-col">
            {list.map((food) => {
              const caloriesKcal = Math.round(food.calories / KJ_PER_KCAL)
              const caloriesPct = targetCalories ? Math.round((caloriesKcal / targetCalories) * 100) : 0
              const proteinPct = targetProtein ? Math.round((food.protein / targetProtein) * 100) : 0
              const isAdding = addingKey === `food-${food.id}`
              return (
                <li key={food.id} className="flex flex-col gap-2 border-t border-border py-4 first:border-t-0 first:pt-0">
                  {/* Row 1: Thumbnail + Name/Details + Add button */}
                  <div className="flex items-start gap-3 pr-2">
                    <button
                      type="button"
                      onClick={() => void openFoodDetails(food.id)}
                      aria-label={`View details for ${food.name}`}
                      className="size-12 shrink-0 overflow-hidden rounded-[4px] bg-track transition-opacity hover:opacity-80"
                    >
                      {food.imageUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={food.imageUrl || "/placeholder.svg"} alt="" className="size-full object-cover" />
                      ) : (
                        <span className="flex size-full items-center justify-center text-faint">
                          <UtensilsCrossed className="size-5" />
                        </span>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => void openFoodDetails(food.id)}
                      className="min-w-0 flex-1 text-left transition-opacity hover:opacity-80"
                    >
                      <p className="text-[13.5px] font-semibold leading-tight text-pretty">
                        {food.name}
                        {(food.brand || food.servingSize || food.servingsPack || food.packSize) && (
                          <span className="block md:ml-2 md:inline text-[11.5px] font-normal text-faint">
                            {food.servingsPack && food.servingSize && food.packSize
                              ? `${food.servingsPack} x ${food.servingSize} servings / ${food.packSize}`
                              : food.brand && food.servingSize
                              ? `${food.brand} · ${food.servingSize}`
                              : food.brand || food.servingSize || ""}
                          </span>
                        )}
                      </p>
                    </button>
                    <button
                      type="button"
                      disabled={isAdding}
                      onClick={() => addFromLibrary(food)}
                      aria-label={`Add ${food.name}`}
                      className="flex size-7 shrink-0 items-center justify-center rounded-full border border-white/15 text-muted-foreground transition-colors hover:border-primary hover:text-primary disabled:cursor-default"
                    >
                      {isAdding ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}
                    </button>
                  </div>
                  
                  {/* Row 2: Macro badges - conditional */}
                  {showNutrition && (
                    <MacroBadges
                      kcal={caloriesKcal}
                      kcalPct={targetCalories ? caloriesPct : null}
                      protein={food.protein}
                      proteinPct={targetProtein ? proteinPct : null}
                      carbs={food.carbs}
                      fat={food.fat}
                    />
                  )}
                  
                  {/* Row 3: Score badges - conditional */}
                  {showNutrition && (
                    <div className="flex shrink-0 items-center gap-1.5">
                      <ProteinScoreBadges proteinG={food.protein} kcal={caloriesKcal} />
                      <CalorieDensityBadge kcal={caloriesKcal} servingSize={food.servingSize} />
                    </div>
                  )}
                </li>
              )
            })}
          </ul>
        </div>
      </>
    )
  }

  function renderMealRow(meal: MealDTO) {
    const totals = mealTotals(meal.ingredients)
    const kcalPct = targetCalories ? Math.round((totals.kcal / targetCalories) * 100) : 0
    const proteinPct = targetProtein ? Math.round((totals.protein / targetProtein) * 100) : 0
    const expanded = expandedMeal === meal.id
    const gramLabel = `${totals.weightG}g`
    const isAdding = addingKey === `meal-${meal.id}`
    return (
      <li key={meal.id} className="flex flex-col">
        {/* Meal summary row */}
        <div className={cn(MEAL_ROW_GRID, "group rounded-[4px] px-2 py-2.5 hover:bg-white/[0.06]")}>
          <div className="flex justify-start">
            <button
              type="button"
              onClick={() => setExpandedMeal(expanded ? null : meal.id)}
              aria-label={expanded ? `Collapse ${meal.name}` : `Expand ${meal.name}`}
              aria-expanded={expanded}
              className="flex size-6 items-center justify-center rounded-[4px] text-faint transition-colors hover:text-foreground"
            >
              <ChevronRight className={cn("size-4 transition-transform", expanded && "rotate-90")} />
            </button>
          </div>
          <span className="flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-[4px] bg-track">
            {meal.imageUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={meal.imageUrl || "/placeholder.svg"} alt="" className="size-full object-cover" />
            ) : (
              <Soup className="size-4 text-faint" />
            )}
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              {meal.favourite ? <Soup className="hidden" /> : null}
              <p className="max-w-full truncate text-[14px] font-semibold leading-tight">{meal.name}</p>
            </div>
            <p className="truncate text-[11.5px] text-faint">
              {totals.count} {totals.count === 1 ? "ingredient" : "ingredients"} · {gramLabel}
            </p>
          </div>
          <span className="flex items-center gap-1.5 text-[13px] font-bold tabular-nums">
            <MacroIcon macro="calories" />
            {totals.kcal}
            {targetCalories ? <span className="font-normal text-faint">({kcalPct}%)</span> : null}
          </span>
          <span className="flex items-center gap-1.5 text-[13px] font-bold tabular-nums">
            <MacroIcon macro="protein" />
            {totals.protein}
            {targetProtein ? <span className="font-normal text-faint">({proteinPct}%)</span> : null}
          </span>
          <span className="flex items-center gap-1.5 text-[13px] font-bold tabular-nums">
            <MacroIcon macro="carbs" />
            {totals.carbs != null ? totals.carbs : "—"}
          </span>
          <span className="flex items-center gap-1.5 text-[13px] font-bold tabular-nums">
            <MacroIcon macro="fat" />
            {totals.fat != null ? totals.fat : "—"}
          </span>
          <div className="flex items-center justify-end">
            <CalorieDensityBadge kcal={totals.kcal} servingSize={`${totals.weightG}g`} />
          </div>
          <div className="flex items-center justify-end">
            <ProteinScoreBadges proteinG={totals.protein} kcal={totals.kcal} />
          </div>
          <div className="flex justify-end">
            <button
              type="button"
              disabled={isAdding}
              onClick={() => addMeal(meal)}
              aria-label={`Add ${meal.name}`}
              className="flex size-7 shrink-0 items-center justify-center rounded-full border border-white/15 text-muted-foreground transition-colors hover:border-primary hover:text-primary disabled:cursor-default"
            >
              {isAdding ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}
            </button>
          </div>
        </div>

        {/* Expanded ingredient breakdown */}
        {expanded ? (
          <ul className="mb-1 ml-2 flex flex-col rounded-[6px] bg-white/[0.03] py-1">
            {meal.ingredients.map((ing) => {
              const n = ingredientNutrition(ing)
              const servingLabel =
                ing.mode === "weight" ? `${ing.amount}${ing.servingSize?.match(/(ml|g)/i)?.[0] ?? "g"}` : `${ing.amount} serving${ing.amount === 1 ? "" : "s"}`
              return (
                <li key={ing.id} className={cn(MEAL_ROW_GRID, "px-2 py-1.5")}>
                  <span />
                  <span className="flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-[4px] bg-track">
                    {ing.imageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={ing.imageUrl || "/placeholder.svg"} alt="" className="size-full object-cover" />
                    ) : (
                      <UtensilsCrossed className="size-3.5 text-faint" />
                    )}
                  </span>
                  <div className="min-w-0">
                    <p className="max-w-full truncate text-[13px] font-medium leading-tight">{ing.name}</p>
                    <p className="truncate text-[11px] text-faint">{servingLabel}</p>
                  </div>
                  <span className="flex items-center gap-1.5 text-[12.5px] tabular-nums text-muted-foreground">
                    <MacroIcon macro="calories" />
                    {Math.round(n.kcal)}
                  </span>
                  <span className="flex items-center gap-1.5 text-[12.5px] tabular-nums text-muted-foreground">
                    <MacroIcon macro="protein" />
                    {Math.round(n.protein)}
                  </span>
                  <span className="flex items-center gap-1.5 text-[12.5px] tabular-nums text-muted-foreground">
                    <MacroIcon macro="carbs" />
                    {ing.carbs != null ? Math.round(n.carbs) : "—"}
                  </span>
                  <span className="flex items-center gap-1.5 text-[12.5px] tabular-nums text-muted-foreground">
                    <MacroIcon macro="fat" />
                    {ing.fat != null ? Math.round(n.fat) : "—"}
                  </span>
                  <div className="flex items-center justify-end">
                    <CalorieDensityBadge kcal={Math.round(n.kcal)} servingSize={servingLabel} />
                  </div>
                  <div className="flex items-center justify-end">
                    <ProteinScoreBadges proteinG={n.protein} kcal={n.kcal} />
                  </div>
                  <span />
                </li>
              )
            })}
          </ul>
        ) : null}
      </li>
    )
  }

  function renderMealsList(filteredMeals: MealDTO[]) {
    return (
            <>
              <div className="hidden flex-col md:flex">
                <div
                  className={cn(
                    MEAL_ROW_GRID,
                    "border-b border-white/10 px-2 pb-2 text-[10.5px] font-bold uppercase tracking-[.08em] text-faint",
                  )}
                >
                  <span />
                  <span />
                  <span>Meal</span>
                  <span>Kcal</span>
                  <span>Protein</span>
                  <span>Carbs</span>
                  <span>Fat</span>
                  <span className="text-right">Kcal score</span>
                  <span className="text-right">P score</span>
                  <span />
                </div>
                <ul className="mt-1 flex flex-col">{filteredMeals.map((meal) => renderMealRow(meal))}</ul>
              </div>
              {/* Mobile: simplified cards */}
              <ul className="flex flex-col md:hidden">
                {filteredMeals.map((meal) => {
                  const totals = mealTotals(meal.ingredients)
                  const isAdding = addingKey === `meal-${meal.id}`
                  return (
                    <li
                      key={meal.id}
                      className="flex items-center gap-3 border-t border-border py-3 first:border-t-0 first:pt-0"
                    >
                      <span className="flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-[4px] bg-track">
                        {meal.imageUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={meal.imageUrl || "/placeholder.svg"} alt="" className="size-full object-cover" />
                        ) : (
                          <Soup className="size-4 text-faint" />
                        )}
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[13.5px] font-semibold leading-tight">{meal.name}</p>
                        <p className="truncate text-[11.5px] text-faint">
                          {totals.count} {totals.count === 1 ? "ingredient" : "ingredients"} · {totals.kcal} kcal ·{" "}
                          {totals.protein}g P
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={isAdding}
                        onClick={() => addMeal(meal)}
                        aria-label={`Add ${meal.name}`}
                        className="flex size-8 shrink-0 items-center justify-center rounded-full border border-white/15 text-muted-foreground transition-colors hover:border-primary hover:text-primary disabled:cursor-default"
                      >
                        {isAdding ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}
                      </button>
                    </li>
                  )
                })}
              </ul>
              <p className="mt-3 pb-1 text-center text-[11.5px] text-faint">
                Showing {filteredMeals.length} {filteredMeals.length === 1 ? "meal" : "meals"}
              </p>
            </>
    )
  }

  const emptyState = (icon: React.ReactNode, text: string) => (
    <div className="flex flex-col items-center gap-3 py-12 text-center text-sm text-muted-foreground">
      {icon}
      <p className="max-w-xs text-pretty">{text}</p>
    </div>
  )

  const loadingState = (
    <div className="flex items-center justify-center gap-2 py-12 text-sm text-muted-foreground">
      <Loader2 className="size-4 animate-spin" />
      Loading…
    </div>
  )

  return (
    <>
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex h-[88svh] max-h-[88svh] flex-col overflow-hidden sm:max-w-5xl">
        <DialogHeader>
          <DialogTitle className="text-2xl font-extrabold tracking-[-0.5px]">Add to {group.name}</DialogTitle>
        </DialogHeader>

        {/* Global search + quantity controls. On the Custom form they stay in the layout (greyed/hidden) so the filter pills don't jump. */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className={cn("relative flex-1 transition-opacity", tab === "quick" && "opacity-40")}>
            <Search className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <input
              aria-label="Search foods and meals"
              className="h-12 w-full rounded-full bg-inset pl-11 pr-4 text-sm text-foreground outline-none transition-colors placeholder:text-muted-foreground hover:bg-inset-hover focus-visible:ring-2 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:hover:bg-inset"
              placeholder="Search foods and meals..."
              value={query}
              disabled={tab === "quick"}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <div className={cn(tab === "quick" && "invisible")} aria-hidden={tab === "quick"} inert={tab === "quick"}>
            {renderQuantityControls(tab === "meals")}
          </div>
        </div>

        {/* Pill filters */}
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { key: "all", label: "All" },
              { key: "favourites", label: "Favs" },
              { key: "recent", label: "Recent" },
              { key: "meals", label: "Templates" },
              { key: "quick", label: "Custom" },
            ] as { key: TabKey; label: string }[]
          ).map((t) => {
            const active = tab === t.key
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => setTab(t.key)}
                className={cn(
                  "rounded-full px-4 py-2 text-[13px] font-bold transition-colors",
                  active ? "bg-white text-black" : "bg-[#232323] text-white hover:bg-[#2a2a2a]",
                )}
              >
                {t.label}
              </button>
            )
          })}
        </div>

        {lastAdded ? (
          <div
            role="status"
            className="flex items-center justify-between gap-3 rounded-full bg-accent py-1.5 pl-4 pr-1.5 text-[13px] text-accent-foreground"
          >
            <span className="min-w-0 truncate font-semibold">
              Added {lastAdded.label} to {group.name}.
            </span>
            <button
              type="button"
              onClick={undoLastAdded}
              disabled={addingKey === "undo"}
              className="flex shrink-0 items-center gap-1.5 rounded-full bg-primary px-3 py-1.5 text-[12px] font-bold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
            >
              {addingKey === "undo" ? <Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> : null}
              Undo
            </button>
          </div>
        ) : null}

        {tab !== "quick" ? (
          <div className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1">
            {tab === "all" ? (
              filtered.length === 0 && filteredMeals.length === 0 ? (
                mealsLoading ? (
                  loadingState
                ) : query.trim() ? (
                  <p className="py-8 text-center text-sm text-muted-foreground">
                    No foods or meals match &quot;{query}&quot;.
                  </p>
                ) : (
                  emptyState(
                    <UtensilsCrossed className="size-6" />,
                    "No foods saved yet. Add some in the Foods tab, or use Custom.",
                  )
                )
              ) : (
                <>
                  {filtered.length > 0 ? renderFoodList(filtered) : null}
                  {filteredMeals.length > 0 ? (
                    <div className={cn(filtered.length > 0 && "mt-6")}>{renderMealsList(filteredMeals)}</div>
                  ) : null}
                </>
              )
            ) : tab === "meals" ? (
              mealsLoading ? (
                loadingState
              ) : filteredMeals.length === 0 ? (
                emptyState(
                  <Soup className="size-6" />,
                  (allMeals?.length ?? 0) === 0
                    ? "No meal templates yet. Build one in the Meals tab, or save a logged section as a template."
                    : `No meal templates match "${query}".`,
                )
              ) : (
                renderMealsList(filteredMeals)
              )
            ) : tab === "recent" ? (
              recentLoading ? (
                loadingState
              ) : !recentFoods || recentFoods.length === 0 ? (
                emptyState(
                  <Clock className="size-6" />,
                  "No recently logged foods yet. Add a food from your library and it will show up here.",
                )
              ) : filteredRecent.length === 0 ? (
                <p className="py-8 text-center text-sm text-muted-foreground">
                  No recent foods match &quot;{query}&quot;.
                </p>
              ) : (
                renderFoodList(filteredRecent)
              )
            ) : !foods.some((f) => f.favourite) ? (
              emptyState(
                <Star className="size-6" />,
                "No favourites yet. Tag foods as favourites from your food library and they'll appear here.",
              )
            ) : filteredFavourites.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">
                No favourites match &quot;{query}&quot;.
              </p>
            ) : (
              renderFoodList(filteredFavourites)
            )}
          </div>
        ) : (
          <div className="min-h-0 flex-1 overflow-y-auto">
            <form onSubmit={submitQuick}>
              <FieldGroup>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <Field>
                    <FieldLabel htmlFor="q-name" className={fieldLabelClass}>
                      Name
                    </FieldLabel>
                    <Input
                      id="q-name"
                      value={quick.name}
                      onChange={(e) => setQuick((s) => ({ ...s, name: e.target.value }))}
                      placeholder="e.g. Banana"
                      className={fieldInput}
                    />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="q-serving" className={fieldLabelClass}>
                      Serving Size
                    </FieldLabel>
                    <div className="flex items-center gap-2">
                      <Input
                        id="q-serving"
                        type="number"
                        inputMode="decimal"
                        min={0}
                        step="any"
                        value={quick.servingSize}
                        onChange={(e) => setQuick((s) => ({ ...s, servingSize: e.target.value }))}
                        placeholder="e.g. 100"
                        className={fieldInput}
                      />
                      <div className="flex shrink-0 items-center rounded-full bg-inset p-1">
                        {(["g", "ml"] as ServingUnit[]).map((unit) => {
                          const active = quick.servingUnitCustom === unit
                          return (
                            <button
                              key={unit}
                              type="button"
                              onClick={() => setQuick((s) => ({ ...s, servingUnitCustom: unit }))}
                              className={cn(
                                "rounded-full px-4 py-2 text-[13px] font-bold transition-colors",
                                active ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-white",
                              )}
                            >
                              {unit}
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  </Field>
                </div>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <Field>
                    <FieldLabel htmlFor="q-cal" className={fieldLabelClass}>
                      Calories
                    </FieldLabel>
                    <Input
                      id="q-cal"
                      type="number"
                      inputMode="decimal"
                      min={0}
                      step="any"
                      value={quick.calories}
                      onChange={(e) => setQuick((s) => ({ ...s, calories: e.target.value }))}
                      placeholder="0"
                      className={fieldInput}
                    />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="q-pro" className={fieldLabelClass}>
                      Protein
                    </FieldLabel>
                    <Input
                      id="q-pro"
                      type="number"
                      inputMode="decimal"
                      min={0}
                      step="any"
                      value={quick.protein}
                      onChange={(e) => setQuick((s) => ({ ...s, protein: e.target.value }))}
                      placeholder="0"
                      className={fieldInput}
                    />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="q-carb" className={fieldLabelClass}>
                      Carbs
                    </FieldLabel>
                    <Input
                      id="q-carb"
                      type="number"
                      inputMode="decimal"
                      min={0}
                      step="any"
                      value={quick.carbs}
                      onChange={(e) => setQuick((s) => ({ ...s, carbs: e.target.value }))}
                      placeholder="0"
                      className={fieldInput}
                    />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="q-fat" className={fieldLabelClass}>
                      Fat
                    </FieldLabel>
                    <Input
                      id="q-fat"
                      type="number"
                      inputMode="decimal"
                      min={0}
                      step="any"
                      value={quick.fat}
                      onChange={(e) => setQuick((s) => ({ ...s, fat: e.target.value }))}
                      placeholder="0"
                      className={fieldInput}
                    />
                  </Field>
                </div>

                <div className="flex justify-center pt-2">
                  <Button type="submit" disabled={pending} className="rounded-full bg-primary px-6 py-2 text-primary-foreground hover:bg-primary/90">
                    <Plus data-icon="inline-start" />
                    Add to {group.name}
                  </Button>
                </div>
              </FieldGroup>
            </form>
          </div>
        )}
      </DialogContent>
    </Dialog>
    <FoodDetailDialog
      open={detailFood != null}
      onOpenChange={(o) => {
        if (!o) setDetailFood(null)
      }}
      food={detailFood}
    />
    </>
  )
}
