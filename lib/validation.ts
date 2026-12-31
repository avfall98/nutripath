import { z } from "zod"
import { ACTIVITY_LEVELS, SEXES } from "@/lib/nutrition"

const DAY_MS = 24 * 60 * 60 * 1000

// Throws a plain Error with a user-presentable message so server actions can
// surface the first validation problem directly in toasts.
export function parseOrThrow<T extends z.ZodType>(schema: T, input: unknown): z.infer<T> {
  const result = schema.safeParse(input)
  if (!result.success) {
    throw new Error(result.error.issues[0]?.message ?? "Invalid input")
  }
  return result.data
}

export const idSchema = z.number().int().positive().max(2_147_483_647)
export const idListSchema = z.array(idSchema).max(200)
export const limitSchema = z.number().int().min(1).max(200)
export const booleanSchema = z.boolean()

export const dateKeySchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Invalid date")
  .refine((value) => {
    const [year, month, day] = value.split("-").map(Number)
    const date = new Date(Date.UTC(year, month - 1, day))
    return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
  }, "Invalid date")

export const dateRangeSchema = z
  .object({ start: dateKeySchema, end: dateKeySchema })
  .refine(({ start, end }) => start <= end, "Invalid date range")
  .refine(({ start, end }) => {
    const span = (Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / DAY_MS
    return span <= 366
  }, "Date range is too large")

// "Today" for copy actions comes from the client so it matches the user's local
// date, which can differ from the server's UTC date by a day either way.
export const recentDateKeySchema = dateKeySchema.refine((value) => {
  return Math.abs(Date.now() - Date.parse(`${value}T00:00:00Z`)) <= 3 * DAY_MS
}, "Date is out of range")

export const quantitySchema = z.number().gt(0).lte(10_000)
export const amountSchema = z.number().min(0).lte(10_000)
const energySchema = z.number().min(0).max(100_000)
const nutrientSchema = z.number().min(0).max(10_000)

const optionalUrlSchema = z
  .string()
  .trim()
  .max(2000, "URL is too long")
  .refine(
    (value) => value === "" || value.startsWith("/") || /^https?:\/\//i.test(value),
    "Enter a valid URL",
  )
  .nullish()

const ingredientModeSchema = z.enum(["serving", "weight"])

export const mealNameSchema = z.string().trim().min(1, "Meal needs a name").max(120, "Meal name is too long")

export const mealInputSchema = z.object({
  name: mealNameSchema,
  imageUrl: optionalUrlSchema,
  ingredients: z
    .array(
      z.object({
        foodId: idSchema,
        amount: amountSchema,
        mode: ingredientModeSchema,
      }),
    )
    .max(200, "Too many ingredients"),
})

export const mealFromEntriesInputSchema = z.object({
  dateKey: dateKeySchema,
  mealGroupId: idSchema,
  name: z.string().trim().min(1, "Template needs a name").max(80, "Template name is too long"),
  favourite: z.boolean().optional(),
})

export const foodInputSchema = z.object({
  name: z.string().trim().min(1, "Food needs a name").max(200, "Food name is too long"),
  brand: z.string().trim().max(120, "Brand is too long").nullish(),
  servingSize: z.string().trim().max(100, "Serving size is too long").nullish(),
  servingsPack: z.string().trim().max(50, "Servings per pack is too long").nullish(),
  packSize: z.string().trim().max(50, "Pack size is too long").nullish(),
  calories: energySchema.nullish(),
  protein: nutrientSchema.nullish(),
  carbs: nutrientSchema.nullish(),
  fat: nutrientSchema.nullish(),
  saturatedFat: nutrientSchema.nullish(),
  sugars: nutrientSchema.nullish(),
  dietaryFiber: nutrientSchema.nullish(),
  sodium: z.number().min(0).max(100_000).nullish(),
  caloriesPerHundred: energySchema.nullish(),
  proteinPerHundred: nutrientSchema.nullish(),
  carbsPerHundred: nutrientSchema.nullish(),
  fatPerHundred: nutrientSchema.nullish(),
  saturatedFatPerHundred: nutrientSchema.nullish(),
  sugarsPerHundred: nutrientSchema.nullish(),
  dietaryFiberPerHundred: nutrientSchema.nullish(),
  sodiumPerHundred: z.number().min(0).max(100_000).nullish(),
  imageUrl: optionalUrlSchema,
  infoUrl: optionalUrlSchema,
})

export const profileInputSchema = z.object({
  age: z.number().int("Age must be a whole number").min(0).max(150).nullish(),
  sex: z.enum(SEXES.map((s) => s.value) as [string, ...string[]], "Invalid sex").nullish(),
  heightCm: z.number().min(0).max(1000).nullish(),
  weightKg: z.number().min(0).max(1000).nullish(),
  targetWeightKg: z.number().min(0).max(1000).nullish(),
  targetCalories: z.number().int("Target calories must be a whole number").min(0).max(100_000).nullish(),
  targetProtein: z.number().int("Target protein must be a whole number").min(0).max(5_000).nullish(),
  activityLevel: z
    .enum(ACTIVITY_LEVELS.map((a) => a.value) as [string, ...string[]], "Invalid activity level")
    .nullish(),
})

export const entryFromFoodInputSchema = z.object({
  dateKey: dateKeySchema,
  foodId: idSchema,
  mealGroupId: idSchema,
  quantity: quantitySchema,
})

export const entriesFromMealInputSchema = z.object({
  dateKey: dateKeySchema,
  mealId: idSchema,
  mealGroupId: idSchema,
  mealQuantity: z.number().gt(0).lte(100).optional(),
})

const quickEntryFields = {
  name: z.string().trim().min(1, "Enter a name for the item").max(120, "Name is too long"),
  calories: energySchema,
  protein: nutrientSchema,
  carbs: nutrientSchema.nullish(),
  fat: nutrientSchema.nullish(),
  quantity: quantitySchema,
  servingSize: z.string().trim().max(100, "Serving size is too long").nullish(),
}

export const quickEntryInputSchema = z.object({
  dateKey: dateKeySchema,
  mealGroupId: idSchema,
  ...quickEntryFields,
})

export const quickEntryUpdateSchema = z.object(quickEntryFields)

export const entryUpdateSchema = z.object({
  foodId: idSchema,
  quantity: quantitySchema,
})

export const mealGroupNameSchema = z.string().trim().min(1, "Enter a meal group name").max(80, "Name is too long")
