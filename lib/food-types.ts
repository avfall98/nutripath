export type LookupSource = "woolworths" | "coles" | "openfoodfacts"

/** Unified product nutrition payload the Add/Edit Food form auto-fills from. */
export type ProductDetails = {
  source: LookupSource
  name: string
  brand: string
  imageUrl: string | null
  infoUrl: string
  servingSize: string
  servingUnit: "g" | "ml"
  servingsPack: string | null
  packSize: string | null
  // Energy stored in kJ, sodium in mg, everything else in grams to match the app.
  caloriesKj: number | null
  protein: number | null
  fat: number | null
  saturatedFat: number | null
  carbs: number | null
  sugars: number | null
  dietaryFiber: number | null
  sodium: number | null
  caloriesKjPer100: number | null
  proteinPer100: number | null
  fatPer100: number | null
  saturatedFatPer100: number | null
  carbsPer100: number | null
  sugarsPer100: number | null
  dietaryFiberPer100: number | null
  sodiumPer100: number | null
  /** True when the source had no nutrition panel (e.g. Coles fresh produce). */
  nutritionPanelMissing?: boolean
}
