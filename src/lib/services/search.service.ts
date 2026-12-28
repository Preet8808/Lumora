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
} from "@/lib/db/schema";
import {
  eq,
  and,
  desc,
  exists,
  getTableColumns,
  ilike,
  inArray,
  sql,
  type SQL,
} from "drizzle-orm";
import { attachItemDetails, ItemWithDetails } from "./items.service";
import { clampLimit, DEFAULT_SEARCH_LIMIT } from "@/lib/pagination";
import { extractNoteSnippet, toLikePattern } from "@/lib/search-utils";

export interface SearchFilters {
  query?: string;
  type?: ItemType;
  status?: ItemStatus;
  tagId?: string;
  collectionId?: string;
  domain?: string;
  isFavorite?: boolean;
  limit?: number;
}

export interface SearchResultItem extends ItemWithDetails {
  matchScore: number;
  matchSnippet?: string;
}

async function fetchNotesForItems(
  db: DbClient,
  itemIds: string[]
): Promise<Map<string, Array<{ id: string; content: string; updatedAt: Date }>>> {
  if (itemIds.length === 0) return new Map();
  const allNotes = await db
    .select({
      itemId: notes.itemId,
      id: notes.id,
      content: notes.content,
      updatedAt: notes.updatedAt,
    })
    .from(notes)
    .where(inArray(notes.itemId, itemIds))
    .orderBy(desc(notes.updatedAt));

  const byItem = new Map<string, Array<{ id: string; content: string; updatedAt: Date }>>();
  for (const row of allNotes) {
    const { itemId, ...note } = row;
    const list = byItem.get(itemId) ?? [];
    list.push(note);
    byItem.set(itemId, list);
  }
  return byItem;
}

function noteSnippet(
  itemNotes: Array<{ content: string }>,
  tokens: string[]
): string | undefined {
  for (const note of itemNotes) {
    const snippet = extractNoteSnippet(note.content, tokens);
    if (snippet) return snippet;
  }
  return undefined;
}

/**
 * DB-level search: filtering, scoring and LIMIT all run in Postgres. Only the
 * matching page's items/notes are hydrated. Note snippets preserve source case.
 */
export async function searchItems(
  userId: string,
  filters: SearchFilters,
  client?: DbClient
): Promise<SearchResultItem[]> {
  const db = client ?? (await getDb());
  const limit = clampLimit(filters.limit, DEFAULT_SEARCH_LIMIT);

  const conditions: SQL[] = [eq(savedItems.userId, userId)];

  if (filters.status) {
    conditions.push(eq(savedItems.status, filters.status));
  }
  if (filters.isFavorite !== undefined) {
    conditions.push(eq(savedItems.isFavorite, filters.isFavorite));
  }
  if (filters.type) {
    conditions.push(eq(savedItems.type, filters.type));
  }
  if (filters.domain) {
    conditions.push(eq(savedItems.domain, filters.domain));
  }

  // Owner-scoped tag/collection filters run before LIMIT (semi-joins).
  if (filters.tagId) {
    const tagId = filters.tagId;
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
              eq(tags.userId, userId)
            )
          )
      )
    );
  }

  if (filters.collectionId) {
    const collectionId = filters.collectionId;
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
              eq(collections.userId, userId)
            )
          )
      )
    );
  }

  const rawQuery = filters.query?.trim() ?? "";
  const tokens = rawQuery ? rawQuery.split(/\s+/).filter(Boolean) : [];

  if (tokens.length === 0) {
    // No text query: newest-first page, all filtering still in SQL.
    const rows = await db
      .select()
      .from(savedItems)
      .where(and(...conditions))
      .orderBy(desc(savedItems.savedAt), desc(savedItems.id))
      .limit(limit);

    if (!rows.length) return [];

    const [enriched, notesByItem] = await Promise.all([
      attachItemDetails(db, userId, rows),
      fetchNotesForItems(
        db,
        rows.map((row) => row.id)
      ),
    ]);

    return enriched.map((item) => ({
      ...item,
      notes: notesByItem.get(item.id) ?? [],
      matchScore: 0,
    }));
  }

  // Score each token in SQL:
  // title +15, tag +10, collection +8, domain +6, note +5, description +3.
  let scoreExpr: SQL = sql`0`;
  for (const token of tokens) {
    const pattern = toLikePattern(token);

    const tagMatch = exists(
      db
        .select({ one: sql`1` })
        .from(itemTags)
        .innerJoin(tags, eq(itemTags.tagId, tags.id))
        .where(
          and(
            eq(itemTags.itemId, savedItems.id),
            eq(tags.userId, userId),
            ilike(tags.name, pattern)
          )
        )
    );

    const collectionMatch = exists(
      db
        .select({ one: sql`1` })
        .from(itemCollections)
        .innerJoin(collections, eq(itemCollections.collectionId, collections.id))
        .where(
          and(
            eq(itemCollections.itemId, savedItems.id),
            eq(collections.userId, userId),
            ilike(collections.name, pattern)
          )
        )
    );

    const noteMatch = exists(
      db
        .select({ one: sql`1` })
        .from(notes)
        .where(and(eq(notes.itemId, savedItems.id), ilike(notes.content, pattern)))
    );

    scoreExpr = sql`${scoreExpr}
      + (case when ${savedItems.title} ilike ${pattern} then 15 else 0 end)
      + (case when ${tagMatch} then 10 else 0 end)
      + (case when ${collectionMatch} then 8 else 0 end)
      + (case when ${savedItems.domain} ilike ${pattern} then 6 else 0 end)
      + (case when ${noteMatch} then 5 else 0 end)
      + (case when ${savedItems.description} ilike ${pattern} then 3 else 0 end)`;
  }

  const scoreSql = sql<number>`(${scoreExpr})`;

  const baseRows = await db
    .select({ ...getTableColumns(savedItems), matchScore: scoreSql })
    .from(savedItems)
    .where(and(...conditions, sql`${scoreSql} > 0`))
    .orderBy(desc(scoreSql), desc(savedItems.savedAt), desc(savedItems.id))
    .limit(limit);

  if (!baseRows.length) return [];

  const rawItems = baseRows.map(({ matchScore, ...item }) => {
    void matchScore;
    return item;
  });

  const [enriched, notesByItem] = await Promise.all([
    attachItemDetails(db, userId, rawItems),
    fetchNotesForItems(
      db,
      rawItems.map((row) => row.id)
    ),
  ]);

  return enriched.map((item, index) => {
    const itemNotes = notesByItem.get(item.id) ?? [];
    const matchScore = Number(baseRows[index]?.matchScore ?? 0);
    return {
      ...item,
      notes: itemNotes,
      matchScore,
      matchSnippet: noteSnippet(itemNotes, tokens),
    };
  });
}
