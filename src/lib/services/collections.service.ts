import { getDb, type DbClient } from "@/lib/db";
import { collections, itemCollections, savedItems, type Collection } from "@/lib/db/schema";
import { eq, and, asc, ne, sql } from "drizzle-orm";
import { randomUUID } from "crypto";
import { isUniqueViolation } from "@/lib/db/errors";
import { ConflictError, ValidationError } from "./errors";
import { NEW_ITEM_WINDOW_MS, collectionColorForCount } from "@/lib/design";

export const COLLECTION_NAME_MAX_LENGTH = 100;
export const COLLECTION_DESCRIPTION_MAX_LENGTH = 500;

export interface CollectionWithCount extends Collection {
  itemCount: number;
  /** Items in this collection saved within the NEW badge recency window. */
  newCount: number;
}

export async function getUserCollections(
  userId: string,
  client?: DbClient
): Promise<CollectionWithCount[]> {
  const db = client ?? (await getDb());

  const userCollections = await db
    .select()
    .from(collections)
    .where(eq(collections.userId, userId))
    .orderBy(asc(collections.name));

  if (!userCollections.length) return [];

  // Only count links to items owned by this user; `newCount` uses real `savedAt`
  // timestamps inside the NEW recency window.
  const newSince = new Date(Date.now() - NEW_ITEM_WINDOW_MS);
  const counts = await db
    .select({
      collectionId: itemCollections.collectionId,
      count: sql<number>`count(*)::int`,
      newCount: sql<number>`(count(*) filter (where ${savedItems.savedAt} >= ${newSince}))::int`,
    })
    .from(itemCollections)
    .innerJoin(savedItems, eq(itemCollections.itemId, savedItems.id))
    .where(eq(savedItems.userId, userId))
    .groupBy(itemCollections.collectionId);

  const countMap = new Map<string, { itemCount: number; newCount: number }>();
  for (const row of counts) {
    countMap.set(row.collectionId, {
      itemCount: Number(row.count) || 0,
      newCount: Number(row.newCount) || 0,
    });
  }

  return userCollections.map((collection) => {
    const tally = countMap.get(collection.id);
    return {
      ...collection,
      itemCount: tally?.itemCount ?? 0,
      newCount: tally?.newCount ?? 0,
    };
  });
}

export async function getCollectionById(
  collectionId: string,
  userId: string,
  client?: DbClient
): Promise<CollectionWithCount | null> {
  const db = client ?? (await getDb());

  const [collection] = await db
    .select()
    .from(collections)
    .where(and(eq(collections.id, collectionId), eq(collections.userId, userId)))
    .limit(1);

  if (!collection) return null;

  const newSince = new Date(Date.now() - NEW_ITEM_WINDOW_MS);
  const [countResult] = await db
    .select({
      count: sql<number>`count(*)::int`,
      newCount: sql<number>`(count(*) filter (where ${savedItems.savedAt} >= ${newSince}))::int`,
    })
    .from(itemCollections)
    .innerJoin(savedItems, eq(itemCollections.itemId, savedItems.id))
    .where(
      and(
        eq(itemCollections.collectionId, collectionId),
        eq(savedItems.userId, userId)
      )
    );

  return {
    ...collection,
    itemCount: Number(countResult?.count) || 0,
    newCount: Number(countResult?.newCount) || 0,
  };
}

export async function createCollection(
  userId: string,
  data: { name: string; description?: string; color?: string; icon?: string },
  client?: DbClient
): Promise<Collection> {
  const name = validateCollectionName(data.name);
  const description = validateDescription(data.description);
  const db = client ?? (await getDb());

  // Collection names are unique per user, case-insensitively (enforced by the
  // unique index on (user_id, lower(name))).
  const [existing] = await db
    .select({ id: collections.id })
    .from(collections)
    .where(and(eq(collections.userId, userId), sql`lower(${collections.name}) = lower(${name})`))
    .limit(1);

  if (existing) throw new ConflictError("A collection with that name already exists");

  // New collections cycle the palette deterministically by creation order.
  let color = data.color;
  if (!color) {
    const [existingCount] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(collections)
      .where(eq(collections.userId, userId));
    color = collectionColorForCount(Number(existingCount?.count) || 0);
  }

  try {
    const [newCollection] = await db
      .insert(collections)
      .values({
        id: randomUUID(),
        userId,
        name,
        description,
        color,
        icon: data.icon || "folder",
        createdAt: new Date(),
        updatedAt: new Date(),
      })
      .returning();

    return newCollection;
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new ConflictError("A collection with that name already exists");
    }
    throw error;
  }
}

export async function updateCollection(
  collectionId: string,
  userId: string,
  data: { name?: string; description?: string; color?: string; icon?: string },
  client?: DbClient
): Promise<Collection | null> {
  const db = client ?? (await getDb());

  const [target] = await db
    .select({ id: collections.id })
    .from(collections)
    .where(and(eq(collections.id, collectionId), eq(collections.userId, userId)))
    .limit(1);

  if (!target) return null;

  const updates: Partial<Collection> = {
    updatedAt: new Date(),
  };

  if (data.name !== undefined) {
    const name = validateCollectionName(data.name);
    const [clash] = await db
      .select({ id: collections.id })
      .from(collections)
      .where(
        and(
          eq(collections.userId, userId),
          ne(collections.id, collectionId),
          sql`lower(${collections.name}) = lower(${name})`
        )
      )
      .limit(1);

    if (clash) throw new ConflictError("A collection with that name already exists");
    updates.name = name;
  }
  if (data.description !== undefined) updates.description = validateDescription(data.description);
  if (data.color !== undefined) updates.color = data.color;
  if (data.icon !== undefined) updates.icon = data.icon;

  try {
    const [updated] = await db
      .update(collections)
      .set(updates)
      .where(and(eq(collections.id, collectionId), eq(collections.userId, userId)))
      .returning();

    return updated || null;
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new ConflictError("A collection with that name already exists");
    }
    throw error;
  }
}

export async function deleteCollection(
  collectionId: string,
  userId: string,
  client?: DbClient
): Promise<boolean> {
  const db = client ?? (await getDb());
  const deleted = await db
    .delete(collections)
    .where(and(eq(collections.id, collectionId), eq(collections.userId, userId)))
    .returning({ id: collections.id });

  return deleted.length > 0;
}

function validateCollectionName(raw: string): string {
  const name = raw.trim();
  if (!name) throw new ValidationError("Collection name is required");
  if (name.length > COLLECTION_NAME_MAX_LENGTH) {
    throw new ValidationError("Collection name is too long");
  }
  return name;
}

function validateDescription(raw: string | undefined): string | null {
  if (raw === undefined) return null;
  const description = raw.trim();
  if (description.length > COLLECTION_DESCRIPTION_MAX_LENGTH) {
    throw new ValidationError("Collection description is too long");
  }
  return description || null;
}
