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
import {
  eq,
  and,
  or,
  asc,
  desc,
  gt,
  lte,
  ilike,
  inArray,
  notInArray,
  exists,
  sql,
  type SQL,
} from "drizzle-orm";
import { randomUUID } from "crypto";
import { NotFoundError } from "./errors";
import {
  assertOwnedCollectionIds,
  assertOwnedItemIds,
  assertOwnedTagIds,
} from "./ownership";
import { normalizeTagName } from "./tags.service";
import { clampLimit, normalizeOffset, type PaginationMeta } from "@/lib/pagination";
import { toLikePattern } from "@/lib/search-utils";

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
  /** Only items the user has started consuming (IN_PROGRESS or partial progress). */
  inProgress?: boolean;
  /** Exclude items whose status is in this list. */
  excludeStatuses?: ItemStatus[];
  /** Only items with a known (non-estimated) duration between 1 and `maxDuration` minutes. */
  maxDuration?: number;
  limit?: number;
  offset?: number;
  sortBy?: "savedAt" | "title" | "progress";
  sortOrder?: "asc" | "desc";
}

export interface PaginatedItems extends PaginationMeta {
  items: ItemWithDetails[];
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
  durationIsEstimate?: boolean;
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
      durationIsEstimate:
        data.duration !== null && data.duration !== undefined && data.duration > 0
          ? data.durationIsEstimate === true
          : false,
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

/**
 * Looks up a user's saved item by its normalized URL, returning the full item
 * with tags/collections/notes. Used by the extension endpoint to answer
 * duplicate saves without re-fetching remote metadata.
 */
export async function getItemByUrl(
  userId: string,
  url: string,
  client?: DbClient
): Promise<ItemWithDetails | null> {
  const db = client ?? (await getDb());
  const [existing] = await db
    .select({ id: savedItems.id })
    .from(savedItems)
    .where(and(eq(savedItems.userId, userId), eq(savedItems.url, url)))
    .limit(1);
  if (!existing) return null;
  return getItemById(existing.id, userId, db);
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

/**
 * Builds the SQL WHERE clause for item listing. Tag/collection filters are
 * expressed as owner-scoped EXISTS subqueries so they run in Postgres before
 * ORDER BY / LIMIT / OFFSET instead of after fetching rows.
 */
function buildItemConditions(db: DbClient, options: GetItemsOptions): SQL | undefined {
  const conditions: SQL[] = [eq(savedItems.userId, options.userId)];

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

  if (options.excludeStatuses?.length) {
    conditions.push(notInArray(savedItems.status, options.excludeStatuses));
  }

  if (options.inProgress) {
    conditions.push(
      sql`${savedItems.status} not in ('FINISHED', 'ARCHIVED') and (${savedItems.status} = 'IN_PROGRESS' or (${savedItems.progress} > 0 and ${savedItems.progress} < 100))`
    );
  }

  if (options.maxDuration !== undefined) {
    // Estimated reading times are not real lengths, so they never qualify as quick wins.
    conditions.push(
      and(
        gt(savedItems.duration, 0),
        lte(savedItems.duration, options.maxDuration),
        eq(savedItems.durationIsEstimate, false)
      )!
    );
  }

  if (options.search?.trim()) {
    const pattern = toLikePattern(options.search.trim());
    conditions.push(
      or(
        ilike(savedItems.title, pattern),
        ilike(savedItems.description, pattern),
        ilike(savedItems.domain, pattern)
      )!
    );
  }

  if (options.tagId) {
    const tagId = options.tagId;
    conditions.push(
      exists(
        db
          .select({ one: sql`1` })
          .from(itemTags)
          .innerJoin(tags, eq(itemTags.tagId, tags.id))
          .where(
            and(
              eq(itemTags.itemId, savedItems.id),
              eq(itemTags.tagId, tagId),
              eq(tags.userId, options.userId)
            )
          )
      )
    );
  }

  if (options.collectionId) {
    const collectionId = options.collectionId;
    conditions.push(
      exists(
        db
          .select({ one: sql`1` })
          .from(itemCollections)
          .innerJoin(collections, eq(itemCollections.collectionId, collections.id))
          .where(
            and(
              eq(itemCollections.itemId, savedItems.id),
              eq(itemCollections.collectionId, collectionId),
              eq(collections.userId, options.userId)
            )
          )
      )
    );
  }

  return and(...conditions);
}

/** Batch-loads owner-scoped tags and collections for a set of items. */
export async function attachItemDetails(
  db: DbClient,
  userId: string,
  rows: SavedItem[]
): Promise<ItemWithDetails[]> {
  if (!rows.length) return [];

  const itemIds = rows.map((item) => item.id);

  const allItemTags = await db
    .select({
      itemId: itemTags.itemId,
      id: tags.id,
      name: tags.name,
      color: tags.color,
    })
    .from(itemTags)
    .innerJoin(tags, eq(itemTags.tagId, tags.id))
    .where(and(inArray(itemTags.itemId, itemIds), eq(tags.userId, userId)));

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
    .where(and(inArray(itemCollections.itemId, itemIds), eq(collections.userId, userId)));

  const tagsByItem = new Map<string, ItemWithDetails["tags"]>();
  for (const link of allItemTags) {
    const list = tagsByItem.get(link.itemId) ?? [];
    list.push({ id: link.id, name: link.name, color: link.color });
    tagsByItem.set(link.itemId, list);
  }

  const collectionsByItem = new Map<string, ItemWithDetails["collections"]>();
  for (const link of allItemCollections) {
    const list = collectionsByItem.get(link.itemId) ?? [];
    list.push({
      id: link.id,
      name: link.name,
      color: link.color,
      icon: link.icon,
    });
    collectionsByItem.set(link.itemId, list);
  }

  return rows.map((item) => ({
    ...item,
    tags: tagsByItem.get(item.id) ?? [],
    collections: collectionsByItem.get(item.id) ?? [],
  }));
}

/**
 * Returns a single page of items plus pagination metadata.
 * `limit` is clamped to 1–100 (default 25) and `offset` to >= 0.
 */
export async function getItems(
  options: GetItemsOptions,
  client?: DbClient
): Promise<PaginatedItems> {
  const db = client ?? (await getDb());
  const limit = clampLimit(options.limit);
  const offset = normalizeOffset(options.offset);
  const where = buildItemConditions(db, options);

  const [countRow] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(savedItems)
    .where(where);

  const total = Number(countRow?.count ?? 0);
  if (total === 0) {
    return { items: [], total, limit, offset };
  }

  const sortCol =
    options.sortBy === "title"
      ? savedItems.title
      : options.sortBy === "progress"
        ? savedItems.progress
        : savedItems.savedAt;

  const orderFn = options.sortOrder === "asc" ? asc : desc;

  // Secondary sort on id keeps page boundaries deterministic when values tie.
  const rows = await db
    .select()
    .from(savedItems)
    .where(where)
    .orderBy(orderFn(sortCol), orderFn(savedItems.id))
    .limit(limit)
    .offset(offset);

  const items = await attachItemDetails(db, options.userId, rows);
  return { items, total, limit, offset };
}

/** Loads every item for a user (with tags/collections) in a single pass. */
export async function getAllItemsWithDetails(
  userId: string,
  client?: DbClient
): Promise<ItemWithDetails[]> {
  const db = client ?? (await getDb());
  const rows = await db
    .select()
    .from(savedItems)
    .where(eq(savedItems.userId, userId))
    .orderBy(desc(savedItems.savedAt), desc(savedItems.id));

  return attachItemDetails(db, userId, rows);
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
    if (updates.duration !== undefined) {
      itemUpdates.duration = updates.duration;
      // A duration supplied through the edit API is user-confirmed, not an estimate.
      itemUpdates.durationIsEstimate = false;
    }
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

  // Single aggregate query: conditional counts + scalar tag/collection counts.
  // No item rows are transferred to the application.
  const [row] = await db
    .select({
      total: sql<number>`count(*)::int`,
      inbox: sql<number>`(count(*) filter (where ${savedItems.status} = 'INBOX'))::int`,
      continue: sql<number>`(count(*) filter (where ${savedItems.status} not in ('FINISHED', 'ARCHIVED') and (${savedItems.status} = 'IN_PROGRESS' or (${savedItems.progress} > 0 and ${savedItems.progress} < 100))))::int`,
      favorites: sql<number>`(count(*) filter (where ${savedItems.isFavorite}))::int`,
      archive: sql<number>`(count(*) filter (where ${savedItems.status} = 'ARCHIVED'))::int`,
      tags: sql<number>`(select count(*)::int from ${tags} where ${tags.userId} = ${userId})`,
      collections: sql<number>`(select count(*)::int from ${collections} where ${collections.userId} = ${userId})`,
    })
    .from(savedItems)
    .where(eq(savedItems.userId, userId));

  return {
    inbox: Number(row?.inbox ?? 0),
    continue: Number(row?.continue ?? 0),
    favorites: Number(row?.favorites ?? 0),
    collections: Number(row?.collections ?? 0),
    tags: Number(row?.tags ?? 0),
    archive: Number(row?.archive ?? 0),
    total: Number(row?.total ?? 0),
  };
}

/**
 * Resolves tag names to tag ids in constant query count (one lookup + one
 * batch insert, plus one re-read only if a concurrent create won a race).
 */
async function findOrCreateTagIdsByName(
  tx: DbClient,
  userId: string,
  rawNames: string[]
): Promise<string[]> {
  const names: string[] = [];
  const seen = new Set<string>();
  for (const raw of rawNames) {
    const name = normalizeTagName(raw);
    if (!name) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    names.push(name);
  }
  if (names.length === 0) return [];

  const selectByLowerNames = async (lowerNames: string[]) =>
    tx
      .select({ id: tags.id, name: tags.name })
      .from(tags)
      .where(and(eq(tags.userId, userId), inArray(sql`lower(${tags.name})`, lowerNames)));

  const byLowerName = new Map<string, string>();
  const existing = await selectByLowerNames(names.map((name) => name.toLowerCase()));
  for (const row of existing) {
    byLowerName.set(row.name.toLowerCase(), row.id);
  }

  const missing = names.filter((name) => !byLowerName.has(name.toLowerCase()));
  if (missing.length > 0) {
    const inserted = await tx
      .insert(tags)
      .values(
        missing.map((name) => ({
          id: randomUUID(),
          userId,
          name,
          color: getRandomTagColor(),
        }))
      )
      .onConflictDoNothing()
      .returning({ id: tags.id, name: tags.name });

    for (const row of inserted) {
      byLowerName.set(row.name.toLowerCase(), row.id);
    }

    // Lost a race with a concurrent create of the same (case-insensitive) name.
    const stillMissing = names.filter((name) => !byLowerName.has(name.toLowerCase()));
    if (stillMissing.length > 0) {
      const raced = await selectByLowerNames(stillMissing.map((name) => name.toLowerCase()));
      for (const row of raced) {
        byLowerName.set(row.name.toLowerCase(), row.id);
      }
    }
  }

  return names
    .map((name) => byLowerName.get(name.toLowerCase()))
    .filter((id): id is string => Boolean(id));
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
