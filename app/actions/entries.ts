"use server"

import { db } from "@/lib/db"
import { entries, foods, mealGroups, mealIngredients, meals, skippedDays } from "@/lib/db/schema"
import { and, asc, eq, gte, inArray, lte } from "drizzle-orm"
import { revalidatePath } from "next/cache"
import { num, num0, toNumeric } from "@/lib/format"
import { parseServingUnit, parseServingWeight } from "@/lib/nutrition"
import { ingredientServings } from "@/lib/meals"
import type { EntryDTO, IngredientMode } from "@/lib/types"
import { requireUserId } from "@/lib/session"
import {
  booleanSchema,
  dateKeySchema,
  dateRangeSchema,
  entriesFromMealInputSchema,
  entryFromFoodInputSchema,
  entryUpdateSchema,
  idListSchema,
  idSchema,
  parseOrThrow,
  quantitySchema,
  quickEntryInputSchema,
  quickEntryUpdateSchema,
  recentDateKeySchema,
} from "@/lib/validation"

// Entry mutations deliberately do not call revalidatePath("/"): the dashboard
// reads entries, skipped days and the rolling average from the GET routes with
// SWR and revalidates those keys after each action. Revalidating the page here
// would only trigger a redundant RSC refresh of the profile/foods/meal-group
// payload. Only server-rendered routes that read this data (e.g. /stats) are
// invalidated.

function serialize(r: typeof entries.$inferSelect): EntryDTO {
  return {
    id: r.id,
    entryDate: r.entryDate,
    mealGroupId: r.mealGroupId,
    mealGroupName: r.mealGroupName,
    foodId: r.foodId,
    name: r.name,
    calories: num0(r.calories),
    protein: num0(r.protein),
    carbs: num(r.carbs),
    fat: num(r.fat),
    quantity: num0(r.quantity),
    servingSize: r.servingSize ?? null,
    servingWeightG: parseServingWeight(r.servingSize),
    servingUnit: r.servingSize ? parseServingUnit(r.servingSize) : null,
  }
}

// Verify a food belongs to the current user; returns the row or throws.
async function requireOwnedFood(userId: string, foodId: number) {
  const [food] = await db
    .select()
    .from(foods)
    .where(and(eq(foods.id, foodId), eq(foods.userId, userId)))
    .limit(1)
  if (!food) throw new Error("Food not found")
  return food
}

// Verify a meal group belongs to the current user; returns the row or throws.
// The group's name is read from the database rather than trusted from the client.
async function requireOwnedMealGroup(userId: string, mealGroupId: number) {
  const [group] = await db
    .select({ id: mealGroups.id, name: mealGroups.name })
    .from(mealGroups)
    .where(and(eq(mealGroups.id, mealGroupId), eq(mealGroups.userId, userId)))
    .limit(1)
  if (!group) throw new Error("Meal group not found")
  return group
}

export async function getEntriesByDate(dateKey: string): Promise<EntryDTO[]> {
  const userId = await requireUserId()
  const key = parseOrThrow(dateKeySchema, dateKey)
  const rows = await db
    .select()
    .from(entries)
    .where(and(eq(entries.userId, userId), eq(entries.entryDate, key)))
    .orderBy(asc(entries.createdAt))
  return rows.map(serialize)
}

export async function getEntriesInRange(startKey: string, endKey: string): Promise<EntryDTO[]> {
  const userId = await requireUserId()
  const range = parseOrThrow(dateRangeSchema, { start: startKey, end: endKey })
  const rows = await db
    .select({ entry: entries, servingSize: foods.servingSize })
    .from(entries)
    .leftJoin(foods, and(eq(entries.foodId, foods.id), eq(foods.userId, userId)))
    .where(
      and(eq(entries.userId, userId), gte(entries.entryDate, range.start), lte(entries.entryDate, range.end)),
    )
    .orderBy(asc(entries.entryDate), asc(entries.createdAt))
  return rows.map(({ entry, servingSize }) => {
    // Prefer the entry's own serving size (custom entries); fall back to the linked food's.
    const effectiveServing = entry.servingSize ?? servingSize
    return {
      ...serialize(entry),
      servingSize: effectiveServing ?? null,
      servingWeightG: parseServingWeight(effectiveServing),
      servingUnit: effectiveServing ? parseServingUnit(effectiveServing) : null,
    }
  })
}

// Add an entry from an existing reusable food.
export async function addEntryFromFood(input: {
  dateKey: string
  foodId: number
  mealGroupId: number
  quantity: number
}) {
  const userId = await requireUserId()
  const parsed = parseOrThrow(entryFromFoodInputSchema, input)
  const food = await requireOwnedFood(userId, parsed.foodId)
  const group = await requireOwnedMealGroup(userId, parsed.mealGroupId)
  const [row] = await db
    .insert(entries)
    .values({
      userId,
      entryDate: parsed.dateKey,
      mealGroupId: group.id,
      mealGroupName: group.name,
      foodId: food.id,
      name: food.name,
      calories: food.calories,
      protein: food.protein,
      carbs: food.carbs,
      fat: food.fat,
      quantity: toNumeric(parsed.quantity) ?? "1",
    })
    .returning({ id: entries.id })
  return row.id
}

// Add a saved meal to the log. Each ingredient becomes its own linked entry so
// the daily log still shows the individual foods and stays editable. The meal's
// nutrition is never stored — quantities are recomputed from the ingredients.
// `mealQuantity` multiplies every ingredient (e.g. 2 = two servings of the meal).
export async function addEntriesFromMeal(input: {
  dateKey: string
  mealId: number
  mealGroupId: number
  mealQuantity?: number
}): Promise<number[]> {
  const userId = await requireUserId()
  const parsed = parseOrThrow(entriesFromMealInputSchema, input)
  const group = await requireOwnedMealGroup(userId, parsed.mealGroupId)

  const [meal] = await db
    .select({ id: meals.id })
    .from(meals)
    .where(and(eq(meals.id, parsed.mealId), eq(meals.userId, userId)))
    .limit(1)
  if (!meal) throw new Error("Meal not found")

  const rows = await db
    .select({ ingredient: mealIngredients, food: foods })
    .from(mealIngredients)
    .innerJoin(foods, eq(mealIngredients.foodId, foods.id))
    .where(eq(mealIngredients.mealId, meal.id))
    .orderBy(asc(mealIngredients.sortOrder), asc(mealIngredients.id))

  const multiplier = parsed.mealQuantity && parsed.mealQuantity > 0 ? parsed.mealQuantity : 1

  const values = rows
    .filter(({ food }) => food.userId === userId)
    .map(({ ingredient, food }) => {
      const mode = (ingredient.mode === "weight" ? "weight" : "serving") as IngredientMode
      const servings =
        ingredientServings({ amount: num0(ingredient.amount), mode, servingSize: food.servingSize }) * multiplier
      return {
        userId,
        entryDate: parsed.dateKey,
        mealGroupId: group.id,
        mealGroupName: group.name,
        foodId: food.id,
        name: food.name,
        calories: food.calories,
        protein: food.protein,
        carbs: food.carbs,
        fat: food.fat,
        quantity: toNumeric(servings) ?? "0",
      }
    })

  const inserted =
    values.length > 0 ? await db.insert(entries).values(values).returning({ id: entries.id }) : []
  return inserted.map((r) => r.id)
}

// Add a one-off entry typed in directly.
export async function addQuickEntry(input: {
  dateKey: string
  mealGroupId: number
  name: string
  calories: number
  protein: number
  carbs?: number | null
  fat?: number | null
  quantity: number
  servingSize?: string | null
}) {
  const userId = await requireUserId()
  const parsed = parseOrThrow(quickEntryInputSchema, input)
  const group = await requireOwnedMealGroup(userId, parsed.mealGroupId)
  const [row] = await db
    .insert(entries)
    .values({
      userId,
      entryDate: parsed.dateKey,
      mealGroupId: group.id,
      mealGroupName: group.name,
      foodId: null,
      name: parsed.name,
      servingSize: parsed.servingSize || null,
      calories: toNumeric(parsed.calories) ?? "0",
      protein: toNumeric(parsed.protein) ?? "0",
      carbs: toNumeric(parsed.carbs),
      fat: toNumeric(parsed.fat),
      quantity: toNumeric(parsed.quantity) ?? "1",
    })
    .returning({ id: entries.id })
  return row.id
}

// Remove several entries at once — used by the "Undo" action after quick-adds.
export async function deleteEntries(ids: number[]) {
  const userId = await requireUserId()
  const clean = parseOrThrow(idListSchema, ids)
  if (clean.length === 0) return
  await db.delete(entries).where(and(eq(entries.userId, userId), inArray(entries.id, clean)))
}

export async function updateEntryQuantity(id: number, quantity: number) {
  const userId = await requireUserId()
  const entryId = parseOrThrow(idSchema, id)
  const nextQuantity = parseOrThrow(quantitySchema, quantity)
  await db
    .update(entries)
    .set({ quantity: toNumeric(nextQuantity) ?? "1" })
    .where(and(eq(entries.id, entryId), eq(entries.userId, userId)))
}

export async function moveEntry(id: number, mealGroupId: number) {
  const userId = await requireUserId()
  const entryId = parseOrThrow(idSchema, id)
  const targetId = parseOrThrow(idSchema, mealGroupId)
  const group = await requireOwnedMealGroup(userId, targetId)
  await db
    .update(entries)
    .set({ mealGroupId: group.id, mealGroupName: group.name })
    .where(and(eq(entries.id, entryId), eq(entries.userId, userId)))
}

// Copy an entry into today's log, in the given meal group. Used to bring a food
// logged on a past (or present) day into today's entries without removing the
// original entry — unlike moveEntry, the source row is left untouched.
// `todayKey` is computed client-side (see Dashboard) so it matches the user's
// local "today" rather than the server's, which may be in a different timezone.
export async function copyEntryToToday(id: number, mealGroupId: number, todayKey: string) {
  const userId = await requireUserId()
  const entryId = parseOrThrow(idSchema, id)
  const targetId = parseOrThrow(idSchema, mealGroupId)
  const dateKey = parseOrThrow(recentDateKeySchema, todayKey)
  const group = await requireOwnedMealGroup(userId, targetId)
  const [entry] = await db
    .select()
    .from(entries)
    .where(and(eq(entries.id, entryId), eq(entries.userId, userId)))
    .limit(1)
  if (!entry) throw new Error("Entry not found")

  await db.insert(entries).values({
    userId,
    entryDate: dateKey,
    mealGroupId: group.id,
    mealGroupName: group.name,
    foodId: entry.foodId,
    name: entry.name,
    servingSize: entry.servingSize,
    calories: entry.calories,
    protein: entry.protein,
    carbs: entry.carbs,
    fat: entry.fat,
    quantity: entry.quantity,
  })
}

export async function updateEntry(id: number, input: { foodId: number; quantity: number }) {
  const userId = await requireUserId()
  const entryId = parseOrThrow(idSchema, id)
  const parsed = parseOrThrow(entryUpdateSchema, input)
  const food = await requireOwnedFood(userId, parsed.foodId)

  await db
    .update(entries)
    .set({
      foodId: food.id,
      name: food.name,
      calories: food.calories,
      protein: food.protein,
      carbs: food.carbs,
      fat: food.fat,
      quantity: toNumeric(parsed.quantity) ?? "1",
    })
    .where(and(eq(entries.id, entryId), eq(entries.userId, userId)))
}

// Update a one-off (custom) entry — the fields typed in directly, no linked food.
export async function updateQuickEntry(
  id: number,
  input: {
    name: string
    calories: number
    protein: number
    carbs?: number | null
    fat?: number | null
    quantity: number
    servingSize?: string | null
  },
) {
  const userId = await requireUserId()
  const entryId = parseOrThrow(idSchema, id)
  const parsed = parseOrThrow(quickEntryUpdateSchema, input)
  await db
    .update(entries)
    .set({
      foodId: null,
      name: parsed.name,
      servingSize: parsed.servingSize || null,
      calories: toNumeric(parsed.calories) ?? "0",
      protein: toNumeric(parsed.protein) ?? "0",
      carbs: toNumeric(parsed.carbs),
      fat: toNumeric(parsed.fat),
      quantity: toNumeric(parsed.quantity) ?? "1",
    })
    .where(and(eq(entries.id, entryId), eq(entries.userId, userId)))
}

export async function deleteEntry(id: number) {
  const userId = await requireUserId()
  const entryId = parseOrThrow(idSchema, id)
  await db.delete(entries).where(and(eq(entries.id, entryId), eq(entries.userId, userId)))
}

// Whether a single day is marked as skipped (excluded from weekly totals).
export async function isDaySkipped(dateKey: string): Promise<boolean> {
  const userId = await requireUserId()
  const key = parseOrThrow(dateKeySchema, dateKey)
  const [row] = await db
    .select({ entryDate: skippedDays.entryDate })
    .from(skippedDays)
    .where(and(eq(skippedDays.userId, userId), eq(skippedDays.entryDate, key)))
    .limit(1)
  return !!row
}

// Return the set of skipped dates within an inclusive range.
export async function getSkippedDaysInRange(startKey: string, endKey: string): Promise<string[]> {
  const userId = await requireUserId()
  const range = parseOrThrow(dateRangeSchema, { start: startKey, end: endKey })
  const rows = await db
    .select({ entryDate: skippedDays.entryDate })
    .from(skippedDays)
    .where(
      and(
        eq(skippedDays.userId, userId),
        gte(skippedDays.entryDate, range.start),
        lte(skippedDays.entryDate, range.end),
      ),
    )
  return rows.map((r) => r.entryDate)
}

// Toggle a day's skipped state. Skipping does NOT delete any food entries — it
// only excludes the day from weekly totals until it's included again.
export async function setDaySkipped(dateKey: string, skipped: boolean) {
  const userId = await requireUserId()
  const key = parseOrThrow(dateKeySchema, dateKey)
  const next = parseOrThrow(booleanSchema, skipped)
  if (next) {
    await db.insert(skippedDays).values({ userId, entryDate: key }).onConflictDoNothing()
  } else {
    await db.delete(skippedDays).where(and(eq(skippedDays.userId, userId), eq(skippedDays.entryDate, key)))
  }
  revalidatePath("/stats")
}
