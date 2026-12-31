"use server"

import { db } from "@/lib/db"
import { entries, foods, mealGroups, meals, mealIngredients } from "@/lib/db/schema"
import { and, asc, desc, eq, inArray } from "drizzle-orm"
import { revalidatePath } from "next/cache"
import { num, num0, toNumeric } from "@/lib/format"
import type { IngredientMode, MealDTO, MealIngredientDTO } from "@/lib/types"
import { requireUserId } from "@/lib/session"
import { deleteImageIfUnused } from "@/lib/image-blobs"
import {
  booleanSchema,
  idSchema,
  mealFromEntriesInputSchema,
  mealInputSchema,
  parseOrThrow,
} from "@/lib/validation"

type MealRow = typeof meals.$inferSelect
type IngredientRow = typeof mealIngredients.$inferSelect
type FoodRow = typeof foods.$inferSelect

function serializeIngredient(row: IngredientRow, food: FoodRow): MealIngredientDTO {
  return {
    id: row.id,
    foodId: row.foodId,
    amount: num0(row.amount),
    mode: (row.mode === "weight" ? "weight" : "serving") as IngredientMode,
    sortOrder: row.sortOrder,
    name: food.name,
    brand: food.brand,
    servingSize: food.servingSize,
    imageUrl: food.imageUrl,
    calories: num0(food.calories),
    protein: num0(food.protein),
    carbs: num(food.carbs),
    fat: num(food.fat),
  }
}

// Assemble full meal DTOs (with their ingredients) for a set of meal rows.
async function withIngredients(userId: string, mealRows: MealRow[]): Promise<MealDTO[]> {
  if (mealRows.length === 0) return []
  const mealIds = mealRows.map((m) => m.id)
  const rows = await db
    .select({ ingredient: mealIngredients, food: foods })
    .from(mealIngredients)
    .innerJoin(foods, eq(mealIngredients.foodId, foods.id))
    .where(inArray(mealIngredients.mealId, mealIds))
    .orderBy(asc(mealIngredients.sortOrder), asc(mealIngredients.id))

  const byMeal = new Map<number, MealIngredientDTO[]>()
  for (const { ingredient, food } of rows) {
    if (food.userId !== userId) continue
    const list = byMeal.get(ingredient.mealId) ?? []
    list.push(serializeIngredient(ingredient, food))
    byMeal.set(ingredient.mealId, list)
  }

  return mealRows.map((m) => ({
    id: m.id,
    name: m.name,
    imageUrl: m.imageUrl,
    favourite: m.favourite,
    ingredients: byMeal.get(m.id) ?? [],
  }))
}

export async function getMeals(): Promise<MealDTO[]> {
  const userId = await requireUserId()
  const mealRows = await db
    .select()
    .from(meals)
    .where(eq(meals.userId, userId))
    .orderBy(desc(meals.createdAt))
  return withIngredients(userId, mealRows)
}

export async function getMealById(id: number): Promise<MealDTO | null> {
  const userId = await requireUserId()
  const mealId = parseOrThrow(idSchema, id)
  const mealRows = await db
    .select()
    .from(meals)
    .where(and(eq(meals.id, mealId), eq(meals.userId, userId)))
    .limit(1)
  if (!mealRows[0]) return null
  const [meal] = await withIngredients(userId, mealRows)
  return meal ?? null
}

// Favourite meals, for the "Favs" filter / add-entry dialog.
export async function getFavouriteMeals(): Promise<MealDTO[]> {
  const userId = await requireUserId()
  const mealRows = await db
    .select()
    .from(meals)
    .where(and(eq(meals.userId, userId), eq(meals.favourite, true)))
    .orderBy(desc(meals.createdAt))
  return withIngredients(userId, mealRows)
}

export type MealIngredientInput = {
  foodId: number
  amount: number
  mode: IngredientMode
}

export type MealInput = {
  name: string
  imageUrl?: string | null
  ingredients: MealIngredientInput[]
}

// Only keep ingredients whose food belongs to the current user.
async function ownedFoodIds(userId: string, foodIds: number[]): Promise<Set<number>> {
  if (foodIds.length === 0) return new Set()
  const rows = await db
    .select({ id: foods.id })
    .from(foods)
    .where(and(eq(foods.userId, userId), inArray(foods.id, foodIds)))
  return new Set(rows.map((r) => r.id))
}

async function replaceIngredients(userId: string, mealId: number, ingredients: MealIngredientInput[]) {
  await db.delete(mealIngredients).where(eq(mealIngredients.mealId, mealId))
  const owned = await ownedFoodIds(
    userId,
    ingredients.map((i) => i.foodId),
  )
  const values = ingredients
    .filter((i) => owned.has(i.foodId))
    .map((i, index) => ({
      mealId,
      foodId: i.foodId,
      amount: toNumeric(i.amount) ?? "1",
      mode: i.mode === "weight" ? "weight" : "serving",
      sortOrder: index,
    }))
  if (values.length > 0) await db.insert(mealIngredients).values(values)
}

export async function createMeal(input: MealInput): Promise<MealDTO> {
  const userId = await requireUserId()
  const parsed = parseOrThrow(mealInputSchema, input)
  const [row] = await db
    .insert(meals)
    .values({ userId, name: parsed.name, imageUrl: parsed.imageUrl || null })
    .returning()
  await replaceIngredients(userId, row.id, parsed.ingredients)
  revalidatePath("/meals")
  revalidatePath("/")
  const meal = await getMealById(row.id)
  return meal!
}

export async function updateMeal(id: number, input: MealInput): Promise<MealDTO> {
  const userId = await requireUserId()
  const mealId = parseOrThrow(idSchema, id)
  const parsed = parseOrThrow(mealInputSchema, input)
  const [previous] = await db
    .select({ imageUrl: meals.imageUrl })
    .from(meals)
    .where(and(eq(meals.id, mealId), eq(meals.userId, userId)))
    .limit(1)
  if (!previous) throw new Error("Meal not found")
  const [row] = await db
    .update(meals)
    .set({ name: parsed.name, imageUrl: parsed.imageUrl || null })
    .where(and(eq(meals.id, mealId), eq(meals.userId, userId)))
    .returning()
  if (!row) throw new Error("Meal not found")
  await replaceIngredients(userId, mealId, parsed.ingredients)
  if (previous.imageUrl !== row.imageUrl) {
    await deleteImageIfUnused(userId, previous.imageUrl)
  }
  revalidatePath("/meals")
  revalidatePath("/")
  const meal = await getMealById(mealId)
  return meal!
}

export async function deleteMeal(id: number) {
  const userId = await requireUserId()
  const mealId = parseOrThrow(idSchema, id)
  const [deleted] = await db
    .delete(meals)
    .where(and(eq(meals.id, mealId), eq(meals.userId, userId)))
    .returning({ imageUrl: meals.imageUrl })
  if (deleted) await deleteImageIfUnused(userId, deleted.imageUrl)
  revalidatePath("/meals")
  revalidatePath("/")
}

export async function toggleMealFavourite(id: number, favourite: boolean) {
  const userId = await requireUserId()
  const mealId = parseOrThrow(idSchema, id)
  const next = parseOrThrow(booleanSchema, favourite)
  await db
    .update(meals)
    .set({ favourite: next })
    .where(and(eq(meals.id, mealId), eq(meals.userId, userId)))
  revalidatePath("/meals")
  revalidatePath("/")
}

// Turn the library foods logged in one meal group on a day into a reusable
// template. Quantities are summed per food (in servings) so duplicate entries
// collapse into a single ingredient. Custom entries without a library food are
// skipped because a template can only reference library foods.
export async function createMealFromEntries(input: {
  dateKey: string
  mealGroupId: number
  name: string
  favourite?: boolean
}): Promise<MealDTO> {
  const userId = await requireUserId()
  const parsed = parseOrThrow(mealFromEntriesInputSchema, input)

  const [group] = await db
    .select({ id: mealGroups.id })
    .from(mealGroups)
    .where(and(eq(mealGroups.id, parsed.mealGroupId), eq(mealGroups.userId, userId)))
    .limit(1)
  if (!group) throw new Error("Meal group not found")

  const rows = await db
    .select({ foodId: entries.foodId, quantity: entries.quantity })
    .from(entries)
    .where(
      and(
        eq(entries.userId, userId),
        eq(entries.entryDate, parsed.dateKey),
        eq(entries.mealGroupId, parsed.mealGroupId),
      ),
    )

  const servingsByFood = new Map<number, number>()
  for (const row of rows) {
    if (row.foodId == null) continue
    const quantity = num0(row.quantity)
    if (quantity <= 0) continue
    servingsByFood.set(row.foodId, (servingsByFood.get(row.foodId) ?? 0) + quantity)
  }
  if (servingsByFood.size === 0) {
    throw new Error("Add at least one library food before saving a template")
  }

  const owned = await ownedFoodIds(userId, [...servingsByFood.keys()])
  const ingredients = [...servingsByFood.entries()]
    .filter(([foodId]) => owned.has(foodId))
    .map(([foodId, quantity], index) => ({
      foodId,
      amount: toNumeric(quantity) ?? "1",
      mode: "serving",
      sortOrder: index,
    }))
  if (ingredients.length === 0) {
    throw new Error("Add at least one library food before saving a template")
  }

  const mealRow = await db.transaction(async (tx) => {
    const [row] = await tx
      .insert(meals)
      .values({ userId, name: parsed.name, favourite: parsed.favourite ?? true })
      .returning()
    await tx
      .insert(mealIngredients)
      .values(ingredients.map((ingredient) => ({ ...ingredient, mealId: row.id })))
    return row
  })

  revalidatePath("/meals")
  revalidatePath("/")
  const meal = await getMealById(mealRow.id)
  return meal!
}

// Copy a meal (and its ingredients) into a new "… (copy)" meal.
export async function duplicateMeal(id: number): Promise<MealDTO> {
  const source = await getMealById(id)
  if (!source) throw new Error("Meal not found")
  const copyName = `${source.name} (copy)`
  return createMeal({
    name: copyName.length > 120 ? copyName.slice(0, 120) : copyName,
    imageUrl: source.imageUrl,
    ingredients: source.ingredients.map((i) => ({ foodId: i.foodId, amount: i.amount, mode: i.mode })),
  })
}
