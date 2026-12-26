import { getDb, type DbClient } from "@/lib/db";
import {
  savedItems,
  itemTags,
  tags,
  itemCollections,
  collections,
  notes,
  type ItemStatus,
  type ItemType,
  type SavedItem,
  type NewSavedItem,
} from "@/lib/db/schema";
import { eq, and, desc, asc, inArray, sql } from "drizzle-orm";
import { randomUUID } from "crypto";
import { NotFoundError } from "./errors";
import {
  assertOwnedCollectionIds,
  assertOwnedItemIds,
  assertOwnedTagIds,
} from "./ownership";
import { normalizeTagName } from "./tags.service";

export interface ItemWithDetails extends SavedItem {
  tags: Array<{ id: string; name: string; color: string | null }>;
  collections: Array<{ id: string; name: string; color: string | null; icon: string | null }>;
  notes?: Array<{ id: string; content: string; updatedAt: Date }>;
}

export interface GetItemsOptions {
  userId: string;
  status?: ItemStatus;
  isFavorite?: boolean;
  type?: ItemType;
  tagId?: string;
  collectionId?: string;
  domain?: string;
  search?: string;
  limit?: number;
  offset?: number;
  sortBy?: "savedAt" | "title" | "progress";
  sortOrder?: "asc" | "desc";
}

export interface CreateItemInput {
  userId: string;
  url: string;
  title: string;
  description?: string;
  domain: string;
  type?: ItemType;
  thumbnailUrl?: string | null;
  faviconUrl?: string | null;
  author?: string | null;
  duration?: number | null;
  stars?: number | null;
  language?: string | null;
  status?: ItemStatus;
  isFavorite?: boolean;
  tagIds?: string[];
  tagNames?: string[];
  collectionIds?: string[];
  note?: string;
}

export interface UpdateItemInput {
  title?: string;
  description?: string;
  status?: ItemStatus;
  isFavorite?: boolean;
  progress?: number;
  duration?: number | null;
  stars?: number | null;
  language?: string | null;
  tagIds?: string[];
  collectionIds?: string[];
}

export interface CreateItemResult {
  item: ItemWithDetails;
  /** True when the URL was already saved for this user; the existing row is returned untouched. */
  duplicate: boolean;
}

/**
 * Status/progress invariants:
 * - FINISHED implies progress = 100 (explicitly setting FINISHED completes the item).
 * - Moving progress to 100 without an explicit status marks the item FINISHED.
 * - Lowering progress on a FINISHED item reopens it (IN_PROGRESS / WANT_TO_READ).
 * - Explicit non-FINISHED statuses are respected (e.g. archiving a finished item
 *   keeps progress at 100).
 */
export function applyLifecycle(
  existing: { status: ItemStatus; progress: number },
  updates: { status?: ItemStatus; progress?: number }
): { status: ItemStatus; progress: number } {
  const status = updates.status ?? existing.status;
  let progress = updates.progress ?? existing.progress;
  progress = Math.min(100, Math.max(0, Math.round(progress)));

  if (updates.status !== undefined) {
    if (updates.status === "FINISHED") progress = 100;
    return { status, progress };
  }

  if (updates.progress !== undefined) {
    if (progress === 100) {
      return { status: "FINISHED", progress };
    }
    if (existing.status === "FINISHED") {
      return { status: progress > 0 ? "IN_PROGRESS" : "WANT_TO_READ", progress };
    }
  }

  return { status, progress };
}

export async function createItem(
  data: CreateItemInput,
  client?: DbClient
): Promise<CreateItemResult> {
  const db = client ?? (await getDb());
  const status: ItemStatus = data.status ?? "INBOX";
  const progress = status === "FINISHED" ? 100 : 0;
  const now = new Date();

  const outcome = await db.transaction(async (tx) => {
    // Duplicate policy: one item per (user, url). A repeat save returns the
    // existing item untouched instead of overwriting user-curated fields.
    const [existing] = await tx
      .select({ id: savedItems.id })
      .from(savedItems)
      .where(and(eq(savedItems.userId, data.userId), eq(savedItems.url, data.url)))
      .limit(1);

    if (existing) {
      return { itemId: existing.id, duplicate: true };
    }

    const ownedTagIds = await assertOwnedTagIds(tx, data.userId, data.tagIds ?? []);
    const ownedCollectionIds = await assertOwnedCollectionIds(
      tx,
      data.userId,
      data.collectionIds ?? []
    );
    const tagIdsFromNames = data.tagNames?.length
      ? await findOrCreateTagIdsByName(tx, data.userId, data.tagNames)
      : [];
    const allTagIds = [...new Set([...ownedTagIds, ...tagIdsFromNames])];

    const itemId = randomUUID();
    const newItem: NewSavedItem = {
      id: itemId,
      userId: data.userId,
      url: data.url,
      title: data.title,
      description: data.description || "",
      domain: data.domain,
      type: data.type ?? "website",
      thumbnailUrl: data.thumbnailUrl || null,
      faviconUrl: data.faviconUrl || null,
      author: data.author || null,
      duration: data.duration ?? null,
      stars: data.stars ?? null,
      language: data.language || null,
      status,
      isFavorite: data.isFavorite ?? false,
      progress,
      savedAt: now,
      updatedAt: now,
    };

    const inserted = await tx
      .insert(savedItems)
      .values(newItem)
      .onConflictDoNothing({ target: [savedItems.userId, savedItems.url] })
      .returning({ id: savedItems.id });

    if (inserted.length === 0) {
      // Lost a race with a concurrent save of the same URL: return the winner.
      const [winner] = await tx
        .select({ id: savedItems.id })
        .from(savedItems)
        .where(and(eq(savedItems.userId, data.userId), eq(savedItems.url, data.url)))
        .limit(1);
      if (!winner) throw new Error("Failed to resolve duplicate item");
      return { itemId: winner.id, duplicate: true };
    }

    if (allTagIds.length > 0) {
      await tx
        .insert(itemTags)
        .values(allTagIds.map((tagId) => ({ itemId, tagId })))
        .onConflictDoNothing();
    }

    if (ownedCollectionIds.length > 0) {
      await tx
        .insert(itemCollections)
        .values(ownedCollectionIds.map((collectionId) => ({ itemId, collectionId })))
        .onConflictDoNothing();
    }

    const noteContent = data.note?.trim();
    if (noteContent) {
      await tx.insert(notes).values({
        id: randomUUID(),
        itemId,
        content: noteContent,
        createdAt: now,
        updatedAt: now,
      });
    }

    return { itemId, duplicate: false };
  });

  const item = await getItemById(outcome.itemId, data.userId, db);
  if (!item) throw new Error("Failed to load saved item");

  return { item, duplicate: outcome.duplicate };
}

export async function getItemById(
  itemId: string,
  userId: string,
  client?: DbClient
): Promise<ItemWithDetails | null> {
  const db = client ?? (await getDb());

  const [item] = await db
    .select()
    .from(savedItems)
    .where(and(eq(savedItems.id, itemId), eq(savedItems.userId, userId)))
    .limit(1);

  if (!item) return null;

  // Only tags/collections owned by the same user are surfaced.
  const tagsResult = await db
    .select({
      id: tags.id,
      name: tags.name,
      color: tags.color,
    })
    .from(itemTags)
    .innerJoin(tags, eq(itemTags.tagId, tags.id))
    .where(and(eq(itemTags.itemId, itemId), eq(tags.userId, userId)));

  const collectionsResult = await db
    .select({
      id: collections.id,
      name: collections.name,
      color: collections.color,
      icon: collections.icon,
    })
    .from(itemCollections)
    .innerJoin(collections, eq(itemCollections.collectionId, collections.id))
    .where(and(eq(itemCollections.itemId, itemId), eq(collections.userId, userId)));

  const notesResult = await db
    .select({
      id: notes.id,
      content: notes.content,
      updatedAt: notes.updatedAt,
    })
    .from(notes)
    .where(eq(notes.itemId, itemId))
    .orderBy(desc(notes.updatedAt));

  return {
    ...item,
    tags: tagsResult,
    collections: collectionsResult,
    notes: notesResult,
  };
}

export async function getItems(
  options: GetItemsOptions,
  client?: DbClient
): Promise<ItemWithDetails[]> {
  const db = client ?? (await getDb());

  const conditions = [eq(savedItems.userId, options.userId)];

  if (options.status) {
    conditions.push(eq(savedItems.status, options.status));
  }

  if (options.isFavorite !== undefined) {
    conditions.push(eq(savedItems.isFavorite, options.isFavorite));
  }

  if (options.type) {
    conditions.push(eq(savedItems.type, options.type));
  }

  if (options.domain) {
    conditions.push(eq(savedItems.domain, options.domain));
  }

  let query = db
    .select()
    .from(savedItems)
    .where(and(...conditions))
    .$dynamic();

  const sortCol =
    options.sortBy === "title"
      ? savedItems.title
      : options.sortBy === "progress"
        ? savedItems.progress
        : savedItems.savedAt;

  const orderFn = options.sortOrder === "asc" ? asc : desc;
  query = query.orderBy(orderFn(sortCol));

  if (options.limit) {
    query = query.limit(options.limit);
  }
  if (options.offset) {
    query = query.offset(options.offset);
  }

  const items = await query;
  if (!items.length) return [];

  const itemIds = items.map((item) => item.id);

  // Batch fetch tags and collections for these items, scoped to the owner.
  const allItemTags = await db
    .select({
      itemId: itemTags.itemId,
      id: tags.id,
      name: tags.name,
      color: tags.color,
    })
    .from(itemTags)
    .innerJoin(tags, eq(itemTags.tagId, tags.id))
    .where(and(inArray(itemTags.itemId, itemIds), eq(tags.userId, options.userId)));

  const allItemCollections = await db
    .select({
      itemId: itemCollections.itemId,
      id: collections.id,
      name: collections.name,
      color: collections.color,
      icon: collections.icon,
    })
    .from(itemCollections)
    .innerJoin(collections, eq(itemCollections.collectionId, collections.id))
    .where(
      and(inArray(itemCollections.itemId, itemIds), eq(collections.userId, options.userId))
    );

  let enrichedItems: ItemWithDetails[] = items.map((item) => {
    const itemTagsList = allItemTags
      .filter((link) => link.itemId === item.id)
      .map((link) => ({ id: link.id, name: link.name, color: link.color }));

    const itemCollectionsList = allItemCollections
      .filter((link) => link.itemId === item.id)
      .map((link) => ({
        id: link.id,
        name: link.name,
        color: link.color,
        icon: link.icon,
      }));

    return {
      ...item,
      tags: itemTagsList,
      collections: itemCollectionsList,
    };
  });

  // Filter in memory for tagId or collectionId if specified.
  if (options.tagId) {
    const tagId = options.tagId;
    enrichedItems = enrichedItems.filter((item) => item.tags.some((t) => t.id === tagId));
  }

  if (options.collectionId) {
    const collectionId = options.collectionId;
    enrichedItems = enrichedItems.filter((item) =>
      item.collections.some((c) => c.id === collectionId)
    );
  }

  return enrichedItems;
}

export async function updateItem(
  itemId: string,
  userId: string,
  updates: UpdateItemInput,
  client?: DbClient
): Promise<ItemWithDetails | null> {
  const db = client ?? (await getDb());

  const found = await db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(savedItems)
      .where(and(eq(savedItems.id, itemId), eq(savedItems.userId, userId)))
      .limit(1);

    if (!existing) return false;

    // Validate every referenced link belongs to this user before writing.
    if (updates.tagIds !== undefined) {
      await assertOwnedTagIds(tx, userId, updates.tagIds);
    }
    if (updates.collectionIds !== undefined) {
      await assertOwnedCollectionIds(tx, userId, updates.collectionIds);
    }

    const itemUpdates: Partial<SavedItem> = {
      updatedAt: new Date(),
    };

    if (updates.title !== undefined) itemUpdates.title = updates.title;
    if (updates.description !== undefined) itemUpdates.description = updates.description;
    if (updates.isFavorite !== undefined) itemUpdates.isFavorite = updates.isFavorite;
    if (updates.duration !== undefined) itemUpdates.duration = updates.duration;
    if (updates.stars !== undefined) itemUpdates.stars = updates.stars;
    if (updates.language !== undefined) itemUpdates.language = updates.language;

    if (updates.status !== undefined || updates.progress !== undefined) {
      const lifecycle = applyLifecycle(existing, updates);
      itemUpdates.status = lifecycle.status;
      itemUpdates.progress = lifecycle.progress;
    }

    await tx
      .update(savedItems)
      .set(itemUpdates)
      .where(and(eq(savedItems.id, itemId), eq(savedItems.userId, userId)));

    if (updates.tagIds !== undefined) {
      const tagIds = [...new Set(updates.tagIds)];
      await tx.delete(itemTags).where(eq(itemTags.itemId, itemId));
      if (tagIds.length > 0) {
        await tx
          .insert(itemTags)
          .values(tagIds.map((tagId) => ({ itemId, tagId })))
          .onConflictDoNothing();
      }
    }

    if (updates.collectionIds !== undefined) {
      const collectionIds = [...new Set(updates.collectionIds)];
      await tx.delete(itemCollections).where(eq(itemCollections.itemId, itemId));
      if (collectionIds.length > 0) {
        await tx
          .insert(itemCollections)
          .values(collectionIds.map((collectionId) => ({ itemId, collectionId })))
          .onConflictDoNothing();
      }
    }

    return true;
  });

  if (!found) return null;
  return getItemById(itemId, userId, db);
}

export async function deleteItem(
  itemId: string,
  userId: string,
  client?: DbClient
): Promise<boolean> {
  const db = client ?? (await getDb());
  const deleted = await db
    .delete(savedItems)
    .where(and(eq(savedItems.id, itemId), eq(savedItems.userId, userId)))
    .returning({ id: savedItems.id });

  return deleted.length > 0;
}

// Bulk Actions

export async function bulkUpdateStatus(
  itemIds: string[],
  userId: string,
  status: ItemStatus,
  client?: DbClient
): Promise<number> {
  const ids = [...new Set(itemIds)];
  if (!ids.length) return 0;
  const db = client ?? (await getDb());

  const values: Partial<SavedItem> = { status, updatedAt: new Date() };
  if (status === "FINISHED") values.progress = 100;

  const updated = await db
    .update(savedItems)
    .set(values)
    .where(and(inArray(savedItems.id, ids), eq(savedItems.userId, userId)))
    .returning({ id: savedItems.id });

  return updated.length;
}

export async function bulkDelete(
  itemIds: string[],
  userId: string,
  client?: DbClient
): Promise<number> {
  const ids = [...new Set(itemIds)];
  if (!ids.length) return 0;
  const db = client ?? (await getDb());

  const deleted = await db
    .delete(savedItems)
    .where(and(inArray(savedItems.id, ids), eq(savedItems.userId, userId)))
    .returning({ id: savedItems.id });

  return deleted.length;
}

export async function bulkAddTag(
  itemIds: string[],
  userId: string,
  tagId: string,
  client?: DbClient
): Promise<number> {
  const ids = [...new Set(itemIds)];
  if (!ids.length) return 0;
  const db = client ?? (await getDb());

  return db.transaction(async (tx) => {
    const [tag] = await tx
      .select({ id: tags.id })
      .from(tags)
      .where(and(eq(tags.id, tagId), eq(tags.userId, userId)))
      .limit(1);

    if (!tag) throw new NotFoundError("Tag not found");

    // Every target item must belong to the caller; otherwise reject the whole
    // batch without writing anything.
    const ownedItemIds = await assertOwnedItemIds(tx, userId, ids);

    const linked = await tx
      .insert(itemTags)
      .values(ownedItemIds.map((itemId) => ({ itemId, tagId })))
      .onConflictDoNothing()
      .returning({ itemId: itemTags.itemId });

    return linked.length;
  });
}

export async function getStats(userId: string, client?: DbClient) {
  const db = client ?? (await getDb());

  const allItems = await db
    .select({
      id: savedItems.id,
      status: savedItems.status,
      isFavorite: savedItems.isFavorite,
      progress: savedItems.progress,
    })
    .from(savedItems)
    .where(eq(savedItems.userId, userId));

  const allTags = await db.select({ id: tags.id }).from(tags).where(eq(tags.userId, userId));
  const allCollections = await db
    .select({ id: collections.id })
    .from(collections)
    .where(eq(collections.userId, userId));

  const inboxCount = allItems.filter((item) => item.status === "INBOX").length;
  const continueCount = allItems.filter(
    (item) =>
      item.status === "IN_PROGRESS" ||
      (item.progress > 0 && item.status !== "FINISHED" && item.status !== "ARCHIVED")
  ).length;
  const favoritesCount = allItems.filter((item) => item.isFavorite).length;
  const archiveCount = allItems.filter((item) => item.status === "ARCHIVED").length;

  return {
    inbox: inboxCount,
    continue: continueCount,
    favorites: favoritesCount,
    collections: allCollections.length,
    tags: allTags.length,
    archive: archiveCount,
    total: allItems.length,
  };
}

async function findOrCreateTagIdsByName(
  tx: DbClient,
  userId: string,
  rawNames: string[]
): Promise<string[]> {
  const names = [...new Set(rawNames.map(normalizeTagName).filter(Boolean))];
  const ids: string[] = [];

  for (const name of names) {
    const [existing] = await tx
      .select({ id: tags.id })
      .from(tags)
      .where(and(eq(tags.userId, userId), sql`lower(${tags.name}) = lower(${name})`))
      .limit(1);

    if (existing) {
      ids.push(existing.id);
      continue;
    }

    const [created] = await tx
      .insert(tags)
      .values({
        id: randomUUID(),
        userId,
        name,
        color: getRandomTagColor(),
      })
      .onConflictDoNothing()
      .returning({ id: tags.id });

    if (created) {
      ids.push(created.id);
      continue;
    }

    // Lost a race with a concurrent create of the same (case-insensitive) name.
    const [raced] = await tx
      .select({ id: tags.id })
      .from(tags)
      .where(and(eq(tags.userId, userId), sql`lower(${tags.name}) = lower(${name})`))
      .limit(1);

    if (raced) ids.push(raced.id);
  }

  return ids;
}

function getRandomTagColor(): string {
  const colors = [
    "#6366f1", // indigo
    "#3b82f6", // blue
    "#06b6d4", // cyan
    "#10b981", // emerald
    "#84cc16", // lime
    "#f59e0b", // amber
    "#f97316", // orange
    "#ec4899", // pink
    "#8b5cf6", // purple
  ];
  return colors[Math.floor(Math.random() * colors.length)];
}
