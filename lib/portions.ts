import { round } from "@/lib/format"
import { parseServingUnit, parseServingWeight } from "@/lib/nutrition"

export type PortionMode = "servings" | "weight"

// One-tap portion presets, expressed in servings.
export const SERVING_PRESETS = [0.5, 1, 1.5, 2]

// Weight presets mirror the serving presets: a 100g serving gives 50, 100, 150, 200.
export function weightPresets(servingSize: string | null | undefined): number[] {
  const servingWeight = parseServingWeight(servingSize)
  if (servingWeight == null) return []
  return SERVING_PRESETS.map((multiplier) => round(servingWeight * multiplier, 1))
}

// Convert an entered weight (in the food's own g/ml unit) into a serving count.
// Returns null when the food has no usable serving weight or the weight isn't positive.
export function servingsFromWeight(
  weight: number,
  servingSize: string | null | undefined,
): number | null {
  const servingWeight = parseServingWeight(servingSize)
  if (servingWeight == null || !Number.isFinite(weight) || weight <= 0) return null
  return round(weight / servingWeight, 3)
}

// Convert a serving count into the food's serving unit (g or ml).
export function weightFromServings(
  servings: number,
  servingSize: string | null | undefined,
): number | null {
  const servingWeight = parseServingWeight(servingSize)
  if (servingWeight == null || !Number.isFinite(servings) || servings <= 0) return null
  return round(servingWeight * servings, 1)
}

// "1", "1.5", "0.25" — trailing zeros trimmed for inputs and stored values.
export function formatQuantity(value: number): string {
  if (!Number.isFinite(value)) return "0"
  return String(round(value, 2))
}

// Human-friendly serving count: 0.5 -> "½", 1.5 -> "1½", 2 -> "2".
export function formatServings(value: number): string {
  const rounded = round(value, 2)
  const whole = Math.floor(rounded)
  const fraction = round(rounded - whole, 2)
  if (fraction === 0) return String(whole)
  if (fraction === 0.5) return whole === 0 ? "½" : `${whole}½`
  return String(rounded)
}

// Actual amount consumed, scaled from the food's base serving ("100g" × 1.5 -> "150g").
export function scaledServingLabel(
  quantity: number,
  servingSize: string | null | undefined,
): string | null {
  const servingWeight = parseServingWeight(servingSize)
  if (servingWeight == null) return servingSize ?? null
  const unit = parseServingUnit(servingSize) ?? "g"
  return `${round(servingWeight * quantity, 1)}${unit}`
}

export function servingUnit(servingSize: string | null | undefined): "g" | "ml" {
  return parseServingUnit(servingSize) ?? "g"
}
