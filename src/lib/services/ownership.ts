import { and, eq, inArray } from "drizzle-orm";
import type { DbClient } from "@/lib/db";
import { collections, savedItems, tags } from "@/lib/db/schema";
import { ValidationError } from "./errors";

/**
 * Ownership guards shared by the services. Every ID supplied by a caller that
 * links to or mutates an existing row must belong to that caller; otherwise an
 * attacker could attach their items to (or read counts of) another tenant.
 */

function uniqueIds(ids: string[]): string[] {
  return [...new Set(ids)];
}

export async function assertOwnedItemIds(
  db: DbClient,
  userId: string,
  itemIds: string[]
): Promise<string[]> {
  const ids = uniqueIds(itemIds);
  if (ids.length === 0) return [];

  const rows = await db
    .select({ id: savedItems.id })
    .from(savedItems)
    .where(and(eq(savedItems.userId, userId), inArray(savedItems.id, ids)));

  if (rows.length !== ids.length) {
    throw new ValidationError("One or more items were not found");
  }
  return ids;
}

export async function assertOwnedTagIds(
  db: DbClient,
  userId: string,
  tagIds: string[]
): Promise<string[]> {
  const ids = uniqueIds(tagIds);
  if (ids.length === 0) return [];

  const rows = await db
    .select({ id: tags.id })
    .from(tags)
    .where(and(eq(tags.userId, userId), inArray(tags.id, ids)));

  if (rows.length !== ids.length) {
    throw new ValidationError("One or more tags were not found");
  }
  return ids;
}

export async function assertOwnedCollectionIds(
  db: DbClient,
  userId: string,
  collectionIds: string[]
): Promise<string[]> {
  const ids = uniqueIds(collectionIds);
  if (ids.length === 0) return [];

  const rows = await db
    .select({ id: collections.id })
    .from(collections)
    .where(and(eq(collections.userId, userId), inArray(collections.id, ids)));

  if (rows.length !== ids.length) {
    throw new ValidationError("One or more collections were not found");
  }
  return ids;
}
