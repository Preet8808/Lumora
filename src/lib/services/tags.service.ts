import { getDb, type DbClient } from "@/lib/db";
import { tags, itemTags, savedItems, type Tag } from "@/lib/db/schema";
import { eq, and, asc, ne, sql } from "drizzle-orm";
import { randomUUID } from "crypto";
import { isUniqueViolation } from "@/lib/db/errors";
import { ConflictError, ValidationError } from "./errors";
import { tagColorForName } from "@/lib/design";

export const TAG_NAME_MAX_LENGTH = 50;

export interface TagWithCount extends Tag {
  itemCount: number;
}

/** Normalizes user-supplied tag names (`" #React "` -> `"React"`). */
export function normalizeTagName(raw: string): string {
  return raw.trim().replace(/^#+/, "").trim();
}

export async function getUserTags(userId: string, client?: DbClient): Promise<TagWithCount[]> {
  const db = client ?? (await getDb());

  const userTags = await db
    .select()
    .from(tags)
    .where(eq(tags.userId, userId))
    .orderBy(asc(tags.name));

  if (!userTags.length) return [];

  // Count only links to items owned by this user. Filtering by savedItems.userId
  // prevents another tenant's items from inflating this user's tag counts.
  const counts = await db
    .select({
      tagId: itemTags.tagId,
      count: sql<number>`count(*)::int`,
    })
    .from(itemTags)
    .innerJoin(savedItems, eq(itemTags.itemId, savedItems.id))
    .where(eq(savedItems.userId, userId))
    .groupBy(itemTags.tagId);

  const countMap = new Map<string, number>();
  for (const row of counts) {
    countMap.set(row.tagId, Number(row.count) || 0);
  }

  return userTags.map((tag) => ({
    ...tag,
    itemCount: countMap.get(tag.id) || 0,
  }));
}

export async function createTag(
  userId: string,
  name: string,
  color?: string,
  client?: DbClient
): Promise<{ tag: Tag; created: boolean }> {
  const cleanName = validateTagName(name);
  const db = client ?? (await getDb());

  // Tag names are unique per user, case-insensitively (backed by a unique index
  // on (user_id, lower(name))). Creating an existing tag is idempotent.
  const [existing] = await db
    .select()
    .from(tags)
    .where(and(eq(tags.userId, userId), sql`lower(${tags.name}) = lower(${cleanName})`))
    .limit(1);

  if (existing) return { tag: existing, created: false };

  try {
    const [inserted] = await db
      .insert(tags)
      .values({
        id: randomUUID(),
        userId,
        name: cleanName,
        color: color || tagColorForName(cleanName),
      })
      .onConflictDoNothing()
      .returning();

    if (inserted) return { tag: inserted, created: true };
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
  }

  // Lost a race with a concurrent create: return the winning row.
  const [raced] = await db
    .select()
    .from(tags)
    .where(and(eq(tags.userId, userId), sql`lower(${tags.name}) = lower(${cleanName})`))
    .limit(1);

  if (!raced) throw new ConflictError("A tag with that name already exists");
  return { tag: raced, created: false };
}

export async function renameTag(
  tagId: string,
  userId: string,
  newName: string,
  client?: DbClient
): Promise<Tag | null> {
  const cleanName = validateTagName(newName);
  const db = client ?? (await getDb());

  const [target] = await db
    .select({ id: tags.id })
    .from(tags)
    .where(and(eq(tags.id, tagId), eq(tags.userId, userId)))
    .limit(1);

  if (!target) return null;

  const [clash] = await db
    .select({ id: tags.id })
    .from(tags)
    .where(
      and(
        eq(tags.userId, userId),
        ne(tags.id, tagId),
        sql`lower(${tags.name}) = lower(${cleanName})`
      )
    )
    .limit(1);

  if (clash) throw new ConflictError("A tag with that name already exists");

  try {
    const [updated] = await db
      .update(tags)
      .set({ name: cleanName })
      .where(and(eq(tags.id, tagId), eq(tags.userId, userId)))
      .returning();

    return updated || null;
  } catch (error) {
    if (isUniqueViolation(error)) {
      throw new ConflictError("A tag with that name already exists");
    }
    throw error;
  }
}

export async function deleteTag(
  tagId: string,
  userId: string,
  client?: DbClient
): Promise<boolean> {
  const db = client ?? (await getDb());
  const deleted = await db
    .delete(tags)
    .where(and(eq(tags.id, tagId), eq(tags.userId, userId)))
    .returning({ id: tags.id });

  return deleted.length > 0;
}

function validateTagName(raw: string): string {
  const cleanName = normalizeTagName(raw);
  if (!cleanName) throw new ValidationError("Tag name cannot be empty");
  if (cleanName.length > TAG_NAME_MAX_LENGTH) {
    throw new ValidationError("Tag name is too long");
  }
  return cleanName;
}
