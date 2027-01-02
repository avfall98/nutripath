"use server"

import { db } from "@/lib/db"
import { entries, foods } from "@/lib/db/schema"
import { and, asc, desc, eq, isNotNull } from "drizzle-orm"
import { revalidatePath } from "next/cache"
import { num, num0, toNumeric } from "@/lib/format"
import type { FoodDTO, FoodSummaryDTO } from "@/lib/types"
import { requireUserId } from "@/lib/session"
import { deleteImageIfUnused } from "@/lib/image-blobs"
import { booleanSchema, foodInputSchema, idSchema, limitSchema, parseOrThrow } from "@/lib/validation"

function serialize(r: typeof foods.$inferSelect): FoodDTO {
  return {
    id: r.id,
    name: r.name,
    brand: r.brand,
    servingSize: r.servingSize,
    servingsPack: r.servingsPack,
    packSize: r.packSize,
    calories: num0(r.calories),
    protein: num0(r.protein),
    carbs: num(r.carbs),
    fat: num(r.fat),
    saturatedFat: num(r.saturatedFat),
    sugars: num(r.sugars),
    dietaryFiber: num(r.dietaryFiber),
    sodium: num(r.sodium),
    caloriesPerHundred: num(r.caloriesPerHundred),
    proteinPerHundred: num(r.proteinPerHundred),
    carbsPerHundred: num(r.carbsPerHundred),
    fatPerHundred: num(r.fatPerHundred),
    saturatedFatPerHundred: num(r.saturatedFatPerHundred),
    sugarsPerHundred: num(r.sugarsPerHundred),
    dietaryFiberPerHundred: num(r.dietaryFiberPerHundred),
    sodiumPerHundred: num(r.sodiumPerHundred),
    imageUrl: r.imageUrl,
    infoUrl: r.infoUrl,
    favourite: r.favourite,
    archived: r.archived,
  }
}

// Archived foods are hidden by default; only the food library asks for them.
export async function getFoods({ includeArchived = false }: { includeArchived?: boolean } = {}): Promise<FoodDTO[]> {
  const userId = await requireUserId()
  const rows = await db
    .select()
    .from(foods)
    .where(includeArchived ? eq(foods.userId, userId) : and(eq(foods.userId, userId), eq(foods.archived, false)))
    .orderBy(asc(foods.name))
  return rows.map(serialize)
}

// Slim projection for the dashboard: its rows and food pickers only need these
// columns, so the full library (per-100 nutrient fields etc.) isn't serialized
// into every dashboard render. Full details are fetched on demand.
export async function getFoodSummaries(): Promise<FoodSummaryDTO[]> {
  const userId = await requireUserId()
  const rows = await db
    .select({
      id: foods.id,
      name: foods.name,
      brand: foods.brand,
      servingSize: foods.servingSize,
      servingsPack: foods.servingsPack,
      packSize: foods.packSize,
      calories: foods.calories,
      protein: foods.protein,
      carbs: foods.carbs,
      fat: foods.fat,
      imageUrl: foods.imageUrl,
      favourite: foods.favourite,
    })
    .from(foods)
    .where(and(eq(foods.userId, userId), eq(foods.archived, false)))
    .orderBy(asc(foods.name))
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    brand: r.brand,
    servingSize: r.servingSize,
    servingsPack: r.servingsPack,
    packSize: r.packSize,
    calories: num0(r.calories),
    protein: num0(r.protein),
    carbs: num(r.carbs),
    fat: num(r.fat),
    imageUrl: r.imageUrl,
    favourite: r.favourite,
  }))
}

export async function getFoodById(id: number): Promise<FoodDTO | null> {
  const userId = await requireUserId()
  const foodId = parseOrThrow(idSchema, id)
  const rows = await db
    .select()
    .from(foods)
    .where(and(eq(foods.id, foodId), eq(foods.userId, userId)))
    .limit(1)
  return rows[0] ? serialize(rows[0]) : null
}

// The N most recently logged library foods (deduped by food, newest first).
// DISTINCT ON lets Postgres keep just the latest entry per food, so we never
// stream a window of raw entry rows to dedupe in JS.
export async function getRecentFoods(limit = 20): Promise<FoodDTO[]> {
  const userId = await requireUserId()
  const max = parseOrThrow(limitSchema, limit)
  const rows = await db
    .selectDistinctOn([entries.foodId], { food: foods, lastLoggedAt: entries.createdAt })
    .from(entries)
    .innerJoin(foods, and(eq(entries.foodId, foods.id), eq(foods.userId, userId), eq(foods.archived, false)))
    .where(and(eq(entries.userId, userId), isNotNull(entries.foodId)))
    .orderBy(asc(entries.foodId), desc(entries.createdAt), desc(entries.id))

  return rows
    .sort((a, b) => b.lastLoggedAt.getTime() - a.lastLoggedAt.getTime())
    .slice(0, max)
    .map(({ food }) => serialize(food))
}

// Foods the user has explicitly tagged as favourites, ordered by name.
export async function getFavouriteFoods(limit = 20): Promise<FoodDTO[]> {
  const userId = await requireUserId()
  const max = parseOrThrow(limitSchema, limit)
  const rows = await db
    .select()
    .from(foods)
    .where(and(eq(foods.userId, userId), eq(foods.favourite, true), eq(foods.archived, false)))
    .orderBy(asc(foods.name))
    .limit(max)

  return rows.map(serialize)
}

// Toggle whether a library food is tagged as a favourite.
export async function toggleFavourite(id: number, favourite: boolean) {
  const userId = await requireUserId()
  const foodId = parseOrThrow(idSchema, id)
  const next = parseOrThrow(booleanSchema, favourite)
  await db
    .update(foods)
    .set({ favourite: next })
    .where(and(eq(foods.id, foodId), eq(foods.userId, userId)))
  revalidatePath("/foods")
  revalidatePath("/")
}

// Archive or restore a library food. Archived foods stay in the library (under
// the "Archived" filter) but are hidden from the food pickers.
export async function setFoodArchived(id: number, archived: boolean) {
  const userId = await requireUserId()
  const foodId = parseOrThrow(idSchema, id)
  const next = parseOrThrow(booleanSchema, archived)
  await db
    .update(foods)
    .set({ archived: next })
    .where(and(eq(foods.id, foodId), eq(foods.userId, userId)))
  revalidatePath("/foods")
  revalidatePath("/")
  revalidatePath("/meals")
}

export type FoodInput = {
  name: string
  brand?: string | null
  servingSize?: string | null
  servingsPack?: string | null
  packSize?: string | null
  calories?: number | null
  protein?: number | null
  carbs?: number | null
  fat?: number | null
  saturatedFat?: number | null
  sugars?: number | null
  dietaryFiber?: number | null
  sodium?: number | null
  caloriesPerHundred?: number | null
  proteinPerHundred?: number | null
  carbsPerHundred?: number | null
  fatPerHundred?: number | null
  saturatedFatPerHundred?: number | null
  sugarsPerHundred?: number | null
  dietaryFiberPerHundred?: number | null
  sodiumPerHundred?: number | null
  imageUrl?: string | null
  infoUrl?: string | null
}

export async function createFood(input: FoodInput): Promise<FoodDTO> {
  const userId = await requireUserId()
  const parsed = parseOrThrow(foodInputSchema, input)
  const [row] = await db
    .insert(foods)
    .values({
      userId,
      name: parsed.name,
      brand: parsed.brand || null,
      servingSize: parsed.servingSize || null,
      servingsPack: parsed.servingsPack || null,
      packSize: parsed.packSize || null,
      calories: toNumeric(parsed.calories) ?? "0",
      protein: toNumeric(parsed.protein) ?? "0",
      carbs: toNumeric(parsed.carbs),
      fat: toNumeric(parsed.fat),
      saturatedFat: toNumeric(parsed.saturatedFat),
      sugars: toNumeric(parsed.sugars),
      dietaryFiber: toNumeric(parsed.dietaryFiber),
      sodium: toNumeric(parsed.sodium),
      caloriesPerHundred: toNumeric(parsed.caloriesPerHundred),
      proteinPerHundred: toNumeric(parsed.proteinPerHundred),
      carbsPerHundred: toNumeric(parsed.carbsPerHundred),
      fatPerHundred: toNumeric(parsed.fatPerHundred),
      saturatedFatPerHundred: toNumeric(parsed.saturatedFatPerHundred),
      sugarsPerHundred: toNumeric(parsed.sugarsPerHundred),
      dietaryFiberPerHundred: toNumeric(parsed.dietaryFiberPerHundred),
      sodiumPerHundred: toNumeric(parsed.sodiumPerHundred),
      imageUrl: parsed.imageUrl || null,
      infoUrl: parsed.infoUrl || null,
    })
    .returning()
  revalidatePath("/foods")
  revalidatePath("/")
  return serialize(row)
}

export async function updateFood(id: number, input: FoodInput): Promise<FoodDTO> {
  const userId = await requireUserId()
  const foodId = parseOrThrow(idSchema, id)
  const parsed = parseOrThrow(foodInputSchema, input)
  const [previous] = await db
    .select({ imageUrl: foods.imageUrl })
    .from(foods)
    .where(and(eq(foods.id, foodId), eq(foods.userId, userId)))
    .limit(1)
  if (!previous) throw new Error("Food not found")
  const [row] = await db
    .update(foods)
    .set({
      name: parsed.name,
      brand: parsed.brand || null,
      servingSize: parsed.servingSize || null,
      servingsPack: parsed.servingsPack || null,
      packSize: parsed.packSize || null,
      calories: toNumeric(parsed.calories) ?? "0",
      protein: toNumeric(parsed.protein) ?? "0",
      carbs: toNumeric(parsed.carbs),
      fat: toNumeric(parsed.fat),
      saturatedFat: toNumeric(parsed.saturatedFat),
      sugars: toNumeric(parsed.sugars),
      dietaryFiber: toNumeric(parsed.dietaryFiber),
      sodium: toNumeric(parsed.sodium),
      caloriesPerHundred: toNumeric(parsed.caloriesPerHundred),
      proteinPerHundred: toNumeric(parsed.proteinPerHundred),
      carbsPerHundred: toNumeric(parsed.carbsPerHundred),
      fatPerHundred: toNumeric(parsed.fatPerHundred),
      saturatedFatPerHundred: toNumeric(parsed.saturatedFatPerHundred),
      sugarsPerHundred: toNumeric(parsed.sugarsPerHundred),
      dietaryFiberPerHundred: toNumeric(parsed.dietaryFiberPerHundred),
      sodiumPerHundred: toNumeric(parsed.sodiumPerHundred),
      imageUrl: parsed.imageUrl || null,
      infoUrl: parsed.infoUrl || null,
    })
    .where(and(eq(foods.id, foodId), eq(foods.userId, userId)))
    .returning()
  if (!row) throw new Error("Food not found")
  if (previous.imageUrl !== row.imageUrl) {
    await deleteImageIfUnused(userId, previous.imageUrl)
  }
  revalidatePath("/foods")
  revalidatePath("/")
  return serialize(row)
}

export async function deleteFood(id: number) {
  const userId = await requireUserId()
  const foodId = parseOrThrow(idSchema, id)
  const [deleted] = await db
    .delete(foods)
    .where(and(eq(foods.id, foodId), eq(foods.userId, userId)))
    .returning({ imageUrl: foods.imageUrl })
  if (deleted) await deleteImageIfUnused(userId, deleted.imageUrl)
  revalidatePath("/foods")
  revalidatePath("/")
}
