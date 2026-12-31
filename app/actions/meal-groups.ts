"use server"

import { db } from "@/lib/db"
import { mealGroups, entries } from "@/lib/db/schema"
import { and, asc, eq, sql } from "drizzle-orm"
import { revalidatePath } from "next/cache"
import type { MealGroupDTO } from "@/lib/types"
import { requireUserId } from "@/lib/session"
import { idSchema, mealGroupNameSchema, parseOrThrow } from "@/lib/validation"

export async function getMealGroups(): Promise<MealGroupDTO[]> {
  const userId = await requireUserId()
  const rows = await db
    .select()
    .from(mealGroups)
    .where(eq(mealGroups.userId, userId))
    .orderBy(asc(mealGroups.sortOrder), asc(mealGroups.id))
  return rows.map((r) => ({ id: r.id, name: r.name, sortOrder: r.sortOrder }))
}

export async function createMealGroup(name: string) {
  const userId = await requireUserId()
  const clean = parseOrThrow(mealGroupNameSchema, name)
  const [{ max }] = await db
    .select({ max: sql<number>`coalesce(max(${mealGroups.sortOrder}), -1)` })
    .from(mealGroups)
    .where(eq(mealGroups.userId, userId))
  await db.insert(mealGroups).values({ userId, name: clean, sortOrder: (max ?? -1) + 1 })
  revalidatePath("/")
  revalidatePath("/profile")
}

export async function renameMealGroup(id: number, name: string) {
  const userId = await requireUserId()
  const groupId = parseOrThrow(idSchema, id)
  const clean = parseOrThrow(mealGroupNameSchema, name)
  await db
    .update(mealGroups)
    .set({ name: clean })
    .where(and(eq(mealGroups.id, groupId), eq(mealGroups.userId, userId)))
  revalidatePath("/")
  revalidatePath("/profile")
}

export async function deleteMealGroup(id: number) {
  const userId = await requireUserId()
  const groupId = parseOrThrow(idSchema, id)
  // Only delete if the group belongs to the current user.
  await db.delete(mealGroups).where(and(eq(mealGroups.id, groupId), eq(mealGroups.userId, userId)))
  // Detach the current user's entries so historical logs remain intact.
  await db
    .update(entries)
    .set({ mealGroupId: null })
    .where(and(eq(entries.mealGroupId, groupId), eq(entries.userId, userId)))
  revalidatePath("/")
  revalidatePath("/profile")
}

export async function reorderMealGroups(orderedIds: number[]) {
  const userId = await requireUserId()
  // The client optimistically inserts groups with temporary negative ids before
  // the server assigns real ones; ignore those rather than rejecting the reorder.
  const ids = (Array.isArray(orderedIds) ? orderedIds : [])
    .filter((id) => typeof id === "number" && Number.isInteger(id) && id > 0 && id <= 2_147_483_647)
    .slice(0, 100)
  await Promise.all(
    ids.map((id, index) =>
      db
        .update(mealGroups)
        .set({ sortOrder: index })
        .where(and(eq(mealGroups.id, id), eq(mealGroups.userId, userId))),
    ),
  )
  revalidatePath("/")
  revalidatePath("/profile")
}
