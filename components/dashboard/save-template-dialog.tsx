"use client"

import { useState, useTransition } from "react"
import { toast } from "sonner"
import { Loader2 } from "lucide-react"
import { createMealFromEntries } from "@/app/actions/meals"
import { isStaleServerActionError, reloadForStaleAction } from "@/lib/stale-action"
import type { MealDTO } from "@/lib/types"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field"

type Props = {
  open: boolean
  onOpenChange: (open: boolean) => void
  dateKey: string
  groupId: number
  groupName: string
  onSaved: (meal: MealDTO) => void
}

// Turns the library foods currently logged in a meal group into a reusable template.
export function SaveTemplateDialog({ open, onOpenChange, dateKey, groupId, groupName, onSaved }: Props) {
  const [name, setName] = useState(`${groupName} template`)
  const [favourite, setFavourite] = useState(true)
  const [pending, startTransition] = useTransition()

  const [prevReset, setPrevReset] = useState({ open, groupName })
  if (prevReset.open !== open || prevReset.groupName !== groupName) {
    setPrevReset({ open, groupName })
    if (open) {
      setName(`${groupName} template`)
      setFavourite(true)
    }
  }

  function submit(e: React.FormEvent) {
    e.preventDefault()
    const trimmed = name.trim()
    if (!trimmed) {
      toast.error("Enter a name for the template.")
      return
    }
    startTransition(async () => {
      try {
        const meal = await createMealFromEntries({
          dateKey,
          mealGroupId: groupId,
          name: trimmed,
          favourite,
        })
        toast.success(`Saved "${meal.name}" as a template.`)
        onSaved(meal)
        onOpenChange(false)
      } catch (err) {
        if (isStaleServerActionError(err) && reloadForStaleAction()) return
        toast.error(err instanceof Error ? err.message : "Could not save template.")
      }
    })
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Save as template</DialogTitle>
          <DialogDescription>
            Saves the library foods in {groupName} as a meal template you can log again in one tap. Custom items
            without a library food are skipped.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit}>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="template-name">Template name</FieldLabel>
              <Input
                id="template-name"
                value={name}
                maxLength={80}
                required
                autoFocus
                onChange={(e) => setName(e.target.value)}
                className="h-11 rounded-md border-0 bg-inset px-3.5 text-sm shadow-none focus-visible:ring-2 focus-visible:ring-ring/40"
              />
            </Field>
            <label className="flex cursor-pointer items-center gap-2.5 text-sm text-muted-foreground">
              <input
                type="checkbox"
                checked={favourite}
                onChange={(e) => setFavourite(e.target.checked)}
                className="size-4 cursor-pointer accent-primary"
              />
              Pin to favourites so it shows first in the template list
            </label>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => onOpenChange(false)}
                className="rounded-full px-4 py-2 text-sm font-semibold text-muted-foreground transition-colors hover:text-foreground"
              >
                Cancel
              </button>
              <Button type="submit" disabled={pending} className="rounded-full px-6 text-primary-foreground">
                {pending ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
                Save template
              </Button>
            </div>
          </FieldGroup>
        </form>
      </DialogContent>
    </Dialog>
  )
}
