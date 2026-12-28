import { getDb, type DbClient } from "@/lib/db";
import { notes, savedItems, type Note } from "@/lib/db/schema";
import { eq, and } from "drizzle-orm";
import { randomUUID } from "crypto";
import { ValidationError } from "./errors";
import { NOTE_MAX_LENGTH } from "@/lib/validation/schemas";

export { NOTE_MAX_LENGTH };

export async function getItemNote(
  itemId: string,
  userId: string,
  client?: DbClient
): Promise<Note | null> {
  const db = client ?? (await getDb());

  // Verify item ownership before reading anything attached to it.
  const [item] = await db
    .select({ id: savedItems.id })
    .from(savedItems)
    .where(and(eq(savedItems.id, itemId), eq(savedItems.userId, userId)))
    .limit(1);

  if (!item) return null;

  const [note] = await db
    .select()
    .from(notes)
    .where(eq(notes.itemId, itemId))
    .limit(1);

  return note || null;
}

/**
 * Creates or replaces the single note for an owned item. `notes.item_id` is
 * unique, so the upsert targets that column and cannot create duplicates under
 * concurrent saves.
 */
export async function upsertItemNote(
  itemId: string,
  userId: string,
  content: string,
  client?: DbClient
): Promise<Note | null> {
  const normalized = content.trim();
  if (!normalized) throw new ValidationError("Note content cannot be empty");
  if (normalized.length > NOTE_MAX_LENGTH) throw new ValidationError("Note is too long");

  const db = client ?? (await getDb());

  const [item] = await db
    .select({ id: savedItems.id })
    .from(savedItems)
    .where(and(eq(savedItems.id, itemId), eq(savedItems.userId, userId)))
    .limit(1);

  if (!item) return null;

  const now = new Date();
  const [saved] = await db
    .insert(notes)
    .values({
      id: randomUUID(),
      itemId,
      content: normalized,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: notes.itemId,
      set: {
        content: normalized,
        updatedAt: now,
      },
    })
    .returning();

  return saved;
}
