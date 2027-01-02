export type ServingUnit = "g" | "ml"

export type FoodFormValues = {
  name: string
  brand: string
  servingSize: string
  servingsPack: string
  packSize: string
  calories: string
  protein: string
  carbs: string
  fat: string
  saturatedFat: string
  sugars: string
  dietaryFiber: string
  sodium: string
  caloriesPerHundred: string
  proteinPerHundred: string
  carbsPerHundred: string
  fatPerHundred: string
  saturatedFatPerHundred: string
  sugarsPerHundred: string
  dietaryFiberPerHundred: string
  sodiumPerHundred: string
  infoUrl: string
}

/**
 * An unsaved food edit, stashed for one automatic reload so a save rejected by
 * a stale client isn't lost. Kept in sessionStorage: it is short-lived and
 * scoped to this browser tab.
 */
export type FoodFormDraft = {
  foodId: number | null
  values: FoodFormValues
  imageUrl: string | null
  servingUnit: ServingUnit
  favourite: boolean
  savedAt: number
}

const STORAGE_KEY = "nutritrack:food-form-draft"
const MAX_AGE_MS = 10 * 60 * 1000

export function saveFoodDraft(draft: Omit<FoodFormDraft, "savedAt">): void {
  if (typeof window === "undefined") return
  try {
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ ...draft, savedAt: Date.now() }))
  } catch {
    // Storage may be unavailable or full; the reload still fixes the save flow.
  }
}

/** Reads the pending draft and removes it so it is restored exactly once. */
export function takeFoodDraft(): FoodFormDraft | null {
  if (typeof window === "undefined") return null
  let raw: string | null = null
  try {
    raw = window.sessionStorage.getItem(STORAGE_KEY)
    if (raw) window.sessionStorage.removeItem(STORAGE_KEY)
  } catch {
    return null
  }
  if (!raw) return null
  try {
    const draft = JSON.parse(raw) as FoodFormDraft
    if (!draft || typeof draft !== "object") return null
    if (typeof draft.savedAt !== "number" || Date.now() - draft.savedAt > MAX_AGE_MS) return null
    if (!draft.values || typeof draft.values !== "object") return null
    return draft
  } catch {
    return null
  }
}

export function clearFoodDraft(): void {
  if (typeof window === "undefined") return
  try {
    window.sessionStorage.removeItem(STORAGE_KEY)
  } catch {
    // Nothing to clean up when storage is unavailable.
  }
}
