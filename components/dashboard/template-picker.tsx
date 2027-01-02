"use client"

import { useMemo, useState, useTransition } from "react"
import Link from "next/link"
import useSWR, { mutate as mutateCache } from "swr"
import { toast } from "sonner"
import { Bookmark, BookmarkPlus, ChevronDown, Loader2, Plus, Soup, UtensilsCrossed } from "lucide-react"
import { addEntriesFromMeal, deleteEntries } from "@/app/actions/entries"
import { isStaleServerActionError, reloadForStaleAction } from "@/lib/stale-action"
import type { MealDTO } from "@/lib/types"
import { fetchJson } from "@/lib/api-client"
import { mealTotals } from "@/lib/meals"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { SaveTemplateDialog } from "@/components/dashboard/save-template-dialog"

type Props = {
  group: { id: number; name: string }
  dateKey: string
  canSaveTemplate: boolean
  onAdded: () => void
}

// One-tap logging for saved meal templates, plus saving the current section as a
// new template. Shares the ["meals"] SWR cache with the add-food dialog.
export function TemplatePicker({ group, dateKey, canSaveTemplate, onAdded }: Props) {
  const [open, setOpen] = useState(false)
  const [saveOpen, setSaveOpen] = useState(false)
  const [pendingId, setPendingId] = useState<number | null>(null)
  const [, startTransition] = useTransition()
  // Meals load when the popover opens so the dashboard page doesn't serialize
  // every saved meal (and its ingredients) on each render.
  const { data: meals, isLoading: mealsLoading } = useSWR<MealDTO[]>(
    open ? ["meals"] : null,
    () => fetchJson<MealDTO[]>("/api/meals"),
  )

  const sorted = useMemo(
    () =>
      [...(meals ?? [])].sort(
        (a, b) => Number(b.favourite) - Number(a.favourite) || a.name.localeCompare(b.name),
      ),
    [meals],
  )

  function addTemplate(meal: MealDTO) {
    if (pendingId != null) return
    setPendingId(meal.id)
    startTransition(async () => {
      try {
        const ids = await addEntriesFromMeal({
          dateKey,
          mealId: meal.id,
          mealGroupId: group.id,
        })
        toast.success(`Added ${meal.name} to ${group.name}.`, {
          action: {
            label: "Undo",
            onClick: () => {
              void deleteEntries(ids)
                .then(() => onAdded())
                .catch((err) => {
                  if (isStaleServerActionError(err) && reloadForStaleAction()) return
                  toast.error("Could not undo.")
                })
            },
          },
        })
        setOpen(false)
        onAdded()
      } catch (err) {
        if (isStaleServerActionError(err) && reloadForStaleAction()) return
        toast.error(err instanceof Error ? err.message : "Could not add template.")
      } finally {
        setPendingId((id) => (id === meal.id ? null : id))
      }
    })
  }

  return (
    <>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          aria-label={`Log a meal template to ${group.name}`}
          className="flex items-center gap-1.5 rounded-full bg-card px-3 py-1.5 text-[12px] font-bold text-muted-foreground transition-colors hover:bg-card-hover hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
        >
          <Soup className="size-3.5" aria-hidden="true" />
          Templates
          <ChevronDown className="size-3" aria-hidden="true" />
        </PopoverTrigger>
        <PopoverContent align="end" className="w-[22rem] max-w-[calc(100vw-2rem)] gap-3 p-3">
          <div>
            <p className="text-sm font-bold">Meal templates</p>
            <p className="text-[11.5px] text-faint">One tap logs every ingredient into {group.name}.</p>
          </div>

          {mealsLoading ? (
            <p className="flex items-center justify-center gap-2 rounded-lg bg-inset px-3 py-4 text-center text-xs text-muted-foreground">
              <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
              Loading templates…
            </p>
          ) : sorted.length === 0 ? (
            <p className="rounded-lg bg-inset px-3 py-4 text-center text-xs text-muted-foreground text-pretty">
              No templates yet. Build one from the Meals tab, or save this section&apos;s library foods below.
            </p>
          ) : (
            <ul className="flex max-h-72 flex-col gap-1 overflow-y-auto">
              {sorted.map((meal) => {
                const totals = mealTotals(meal.ingredients)
                const isAdding = pendingId === meal.id
                return (
                  <li key={meal.id}>
                    <button
                      type="button"
                      disabled={pendingId != null}
                      onClick={() => addTemplate(meal)}
                      className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left transition-colors hover:bg-white/[0.08] disabled:cursor-default disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
                    >
                      <span className="flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-[4px] bg-track">
                        {meal.imageUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={meal.imageUrl || "/placeholder.svg"} alt="" className="size-full object-cover" />
                        ) : (
                          <Soup className="size-4 text-faint" aria-hidden="true" />
                        )}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1.5">
                          {meal.favourite ? (
                            <Bookmark className="size-3 shrink-0 fill-current text-primary" aria-label="Favourite" />
                          ) : null}
                          <span className="truncate text-[13.5px] font-semibold leading-tight">{meal.name}</span>
                        </span>
                        <span className="block truncate text-[11.5px] tabular-nums text-faint">
                          {totals.kcal} kcal · {totals.protein} g protein · {totals.count} ingredient
                          {totals.count === 1 ? "" : "s"}
                        </span>
                      </span>
                      <span className="flex size-7 shrink-0 items-center justify-center rounded-full border border-white/15 text-muted-foreground">
                        {isAdding ? (
                          <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                          <Plus className="size-3.5" aria-hidden="true" />
                        )}
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}

          <div className="flex flex-col gap-1 border-t border-white/10 pt-2">
            {canSaveTemplate ? (
              <button
                type="button"
                onClick={() => {
                  setOpen(false)
                  setSaveOpen(true)
                }}
                className="flex items-center gap-2 rounded-lg px-2 py-2 text-left text-[12.5px] font-semibold text-muted-foreground transition-colors hover:bg-white/[0.08] hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
              >
                <BookmarkPlus className="size-4" aria-hidden="true" />
                Save {group.name} as a new template…
              </button>
            ) : null}
            <Link
              href="/meals"
              className="flex items-center gap-2 rounded-lg px-2 py-2 text-[12.5px] font-semibold text-muted-foreground transition-colors hover:bg-white/[0.08] hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
            >
              <UtensilsCrossed className="size-4" aria-hidden="true" />
              Manage templates
            </Link>
          </div>
        </PopoverContent>
      </Popover>

      <SaveTemplateDialog
        open={saveOpen}
        onOpenChange={setSaveOpen}
        dateKey={dateKey}
        groupId={group.id}
        groupName={group.name}
        onSaved={() => {
          void mutateCache(["meals"])
        }}
      />
    </>
  )
}
