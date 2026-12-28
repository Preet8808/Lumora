import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import type { DbClient } from "@/lib/db";
import { createTestDb, createTestUser } from "@/lib/db/test-utils";
import { itemCollections, itemTags, notes, savedItems } from "@/lib/db/schema";
import { eq } from "drizzle-orm";
import {
  applyLifecycle,
  bulkAddTag,
  bulkDelete,
  bulkUpdateStatus,
  createItem,
  deleteItem,
  getItemById,
  getItems,
  updateItem,
} from "./items.service";
import { createTag, deleteTag, getUserTags, renameTag } from "./tags.service";
import {
  createCollection,
  deleteCollection,
  getCollectionById,
  getUserCollections,
  updateCollection,
} from "./collections.service";
import { getItemNote, upsertItemNote } from "./notes.service";
import { searchItems } from "./search.service";
import { ConflictError, NotFoundError, ValidationError } from "./errors";

let client: PGlite;
let db: DbClient;

beforeEach(async () => {
  ({ client, db } = await createTestDb());
  await createTestUser(db, "alice");
  await createTestUser(db, "bob");
});

afterEach(async () => {
  await client.close();
});

describe("tenant isolation and ownership", () => {
  it("rejects linking another user's tag or collection on create and rolls back", async () => {
    const { tag: bobTag } = await createTag("bob", "bob-tag", undefined, db);
    const bobCollection = await createCollection("bob", { name: "Bob Col" }, db);

    await expect(
      createItem(
        {
          userId: "alice",
          url: "https://a.test/1",
          title: "A",
          domain: "a.test",
          tagIds: [bobTag.id],
        },
        db
      )
    ).rejects.toBeInstanceOf(ValidationError);

    await expect(
      createItem(
        {
          userId: "alice",
          url: "https://a.test/1",
          title: "A",
          domain: "a.test",
          collectionIds: [bobCollection.id],
        },
        db
      )
    ).rejects.toBeInstanceOf(ValidationError);

    await expect(
      createItem(
        {
          userId: "alice",
          url: "https://a.test/1",
          title: "A",
          domain: "a.test",
          tagIds: ["does-not-exist"],
        },
        db
      )
    ).rejects.toBeInstanceOf(ValidationError);

    // No partial writes were left behind by the failed creates.
    expect((await getItems({ userId: "alice" }, db)).items).toHaveLength(0);
    expect(await db.select().from(itemTags)).toHaveLength(0);
    expect(await db.select().from(itemCollections)).toHaveLength(0);
  });

  it("resolves tagNames per user, case-insensitively and without duplicates", async () => {
    const { tag: bobTag } = await createTag("bob", "Shared", "#111111", db);

    const created = await createItem(
      {
        userId: "alice",
        url: "https://a.test/tags",
        title: "A",
        domain: "a.test",
        tagNames: ["#Shared", " shared ", "SHARED"],
      },
      db
    );

    expect(created.item.tags).toHaveLength(1);
    expect(created.item.tags[0].name).toBe("Shared");
    expect(created.item.tags[0].id).not.toBe(bobTag.id);

    // Creating the same tag again for alice is idempotent and returns her row.
    const again = await createTag("alice", "shared", undefined, db);
    expect(again.created).toBe(false);
    expect(again.tag.id).toBe(created.item.tags[0].id);

    // Bob's tag is still unlinked and his counts are unaffected.
    const bobTags = await getUserTags("bob", db);
    expect(bobTags).toHaveLength(1);
    expect(bobTags[0].itemCount).toBe(0);
  });

  it("validates tag/collection ownership on update and rolls back partial changes", async () => {
    const { item: aliceItem } = await createItem(
      {
        userId: "alice",
        url: "https://a.test/upd",
        title: "Original title",
        domain: "a.test",
        tagNames: ["mine"],
      },
      db
    );
    const { tag: aliceTag } = await createTag("alice", "alice-tag", undefined, db);
    const { tag: bobTag } = await createTag("bob", "bob-tag", undefined, db);
    const bobCollection = await createCollection("bob", { name: "Bob Col" }, db);
    const originalTagIds = aliceItem.tags.map((t) => t.id);

    await expect(
      updateItem(
        aliceItem.id,
        "alice",
        { title: "Changed", tagIds: [aliceTag.id, bobTag.id] },
        db
      )
    ).rejects.toBeInstanceOf(ValidationError);

    await expect(
      updateItem(
        aliceItem.id,
        "alice",
        { title: "Changed", collectionIds: [bobCollection.id] },
        db
      )
    ).rejects.toBeInstanceOf(ValidationError);

    const reloaded = await getItemById(aliceItem.id, "alice", db);
    expect(reloaded?.title).toBe("Original title");
    expect(reloaded?.tags.map((t) => t.id)).toEqual(originalTagIds);

    const updated = await updateItem(
      aliceItem.id,
      "alice",
      { tagIds: [aliceTag.id], collectionIds: [] },
      db
    );
    expect(updated?.tags.map((t) => t.id)).toEqual([aliceTag.id]);
    expect(updated?.collections).toEqual([]);
  });

  it("keeps reads and updates scoped to the owning user", async () => {
    const { item: bobItem } = await createItem(
      {
        userId: "bob",
        url: "https://b.test/1",
        title: "Bob item",
        domain: "b.test",
        tagNames: ["bob-tag"],
        collectionIds: [],
      },
      db
    );

    expect(await getItemById(bobItem.id, "alice", db)).toBeNull();
    expect(await updateItem(bobItem.id, "alice", { title: "stolen" }, db)).toBeNull();
    expect((await getItemById(bobItem.id, "bob", db))?.title).toBe("Bob item");
    expect((await getItems({ userId: "alice" }, db)).items).toHaveLength(0);
  });

  it("delete/bulk mutations only touch owned rows and report honest counts", async () => {
    const { item: aliceItem } = await createItem(
      { userId: "alice", url: "https://a.test/1", title: "A1", domain: "a.test" },
      db
    );
    const { item: bobItem } = await createItem(
      { userId: "bob", url: "https://b.test/1", title: "B1", domain: "b.test" },
      db
    );

    expect(await deleteItem(bobItem.id, "alice", db)).toBe(false);
    expect(await deleteItem("missing", "alice", db)).toBe(false);
    expect(await getItemById(bobItem.id, "bob", db)).not.toBeNull();
    expect(await deleteItem(aliceItem.id, "alice", db)).toBe(true);
    expect(await deleteItem(aliceItem.id, "alice", db)).toBe(false);

    const { item: a1 } = await createItem(
      { userId: "alice", url: "https://a.test/2", title: "A2", domain: "a.test" },
      db
    );
    const { item: a2 } = await createItem(
      { userId: "alice", url: "https://a.test/3", title: "A3", domain: "a.test" },
      db
    );

    // Bob's bulk update reaches only his own row even when Alice's ids are supplied.
    expect(await bulkUpdateStatus([a1.id, a2.id, bobItem.id], "bob", "ARCHIVED", db)).toBe(1);
    expect((await getItemById(a1.id, "alice", db))?.status).toBe("INBOX");
    expect((await getItemById(bobItem.id, "bob", db))?.status).toBe("ARCHIVED");

    expect(await bulkDelete([a1.id, a2.id], "bob", db)).toBe(0);
    expect(await bulkDelete([a1.id, "nope"], "alice", db)).toBe(1);
    expect(await getItemById(a1.id, "alice", db)).toBeNull();
    expect(await getItemById(a2.id, "alice", db)).not.toBeNull();

    expect(await bulkUpdateStatus([a2.id], "alice", "FINISHED", db)).toBe(1);
    const finished = await getItemById(a2.id, "alice", db);
    expect(finished?.status).toBe("FINISHED");
    expect(finished?.progress).toBe(100);
  });

  it("bulkAddTag requires owning the tag and every target item", async () => {
    const { tag: aliceTag } = await createTag("alice", "alice-tag", undefined, db);
    const { tag: bobTag } = await createTag("bob", "bob-tag", undefined, db);
    const { item: aliceItem } = await createItem(
      { userId: "alice", url: "https://a.test/ba", title: "A", domain: "a.test" },
      db
    );
    const { item: bobItem } = await createItem(
      { userId: "bob", url: "https://b.test/ba", title: "B", domain: "b.test" },
      db
    );

    await expect(
      bulkAddTag([aliceItem.id], "alice", bobTag.id, db)
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      bulkAddTag([bobItem.id], "alice", aliceTag.id, db)
    ).rejects.toBeInstanceOf(ValidationError);
    await expect(
      bulkAddTag([aliceItem.id, bobItem.id], "alice", aliceTag.id, db)
    ).rejects.toBeInstanceOf(ValidationError);

    // Rejected batches wrote nothing.
    expect(await db.select().from(itemTags)).toHaveLength(0);

    expect(await bulkAddTag([aliceItem.id], "alice", aliceTag.id, db)).toBe(1);
    // Idempotent: already-linked items are not counted again.
    expect(await bulkAddTag([aliceItem.id], "alice", aliceTag.id, db)).toBe(0);
    expect((await getItemById(bobItem.id, "bob", db))?.tags).toHaveLength(0);
  });

  it("counts and detail views ignore cross-tenant links from legacy data", async () => {
    const { tag: aliceTag } = await createTag("alice", "alice-tag", undefined, db);
    const { tag: bobTag } = await createTag("bob", "bob-tag", undefined, db);
    const aliceCollection = await createCollection("alice", { name: "Alice Col" }, db);
    const bobCollection = await createCollection("bob", { name: "Bob Col" }, db);

    const { item: aliceItem } = await createItem(
      {
        userId: "alice",
        url: "https://a.test/1",
        title: "A",
        domain: "a.test",
        tagIds: [aliceTag.id],
        collectionIds: [aliceCollection.id],
      },
      db
    );
    const { item: bobItem } = await createItem(
      {
        userId: "bob",
        url: "https://b.test/1",
        title: "B",
        domain: "b.test",
        tagIds: [bobTag.id],
        collectionIds: [bobCollection.id],
      },
      db
    );

    // Simulate legacy cross-tenant links that bypassed ownership checks.
    await db.insert(itemTags).values({ itemId: bobItem.id, tagId: aliceTag.id });
    await db
      .insert(itemCollections)
      .values({ itemId: bobItem.id, collectionId: aliceCollection.id });

    const aliceTags = await getUserTags("alice", db);
    expect(aliceTags.find((t) => t.id === aliceTag.id)?.itemCount).toBe(1);

    const bobTags = await getUserTags("bob", db);
    expect(bobTags.find((t) => t.id === bobTag.id)?.itemCount).toBe(1);

    const aliceCollections = await getUserCollections("alice", db);
    expect(aliceCollections.find((c) => c.id === aliceCollection.id)?.itemCount).toBe(1);
    expect((await getCollectionById(aliceCollection.id, "alice", db))?.itemCount).toBe(1);
    expect(await getCollectionById(aliceCollection.id, "bob", db)).toBeNull();

    // Bob's item only exposes Bob-owned tags/collections.
    const bobReloaded = await getItemById(bobItem.id, "bob", db);
    expect(bobReloaded?.tags.map((t) => t.id)).toEqual([bobTag.id]);
    expect(bobReloaded?.collections.map((c) => c.id)).toEqual([bobCollection.id]);

    // Filtering Alice's list by Bob's tag never yields anything.
    expect((await getItems({ userId: "alice", tagId: bobTag.id }, db)).items).toHaveLength(0);
    expect(
      await getItems({ userId: "alice" }, db).then((page) => page.items.map((i) => i.id))
    ).toEqual([
      aliceItem.id,
    ]);
  });
});

describe("data integrity", () => {
  it("deduplicates saves per (user, url), returns the existing item untouched and is race-safe", async () => {
    const first = await createItem(
      {
        userId: "alice",
        url: "https://dup.test/x",
        title: "Original",
        domain: "dup.test",
        tagNames: ["keep"],
        note: "my note",
      },
      db
    );
    expect(first.duplicate).toBe(false);

    const second = await createItem(
      {
        userId: "alice",
        url: "https://dup.test/x",
        title: "Overwrite?",
        domain: "dup.test",
        status: "ARCHIVED",
        isFavorite: true,
        tagNames: ["other"],
        note: "changed",
      },
      db
    );
    expect(second.duplicate).toBe(true);
    expect(second.item.id).toBe(first.item.id);
    expect(second.item.title).toBe("Original");
    expect(second.item.status).toBe("INBOX");
    expect(second.item.isFavorite).toBe(false);
    expect(second.item.tags.map((t) => t.name)).toEqual(["keep"]);
    expect(second.item.notes?.map((n) => n.content)).toEqual(["my note"]);

    // The same URL can be saved independently by another user.
    const bobSame = await createItem(
      { userId: "bob", url: "https://dup.test/x", title: "Bob's copy", domain: "dup.test" },
      db
    );
    expect(bobSame.duplicate).toBe(false);
    expect(bobSame.item.id).not.toBe(first.item.id);

    // Concurrent duplicate saves resolve to one row and one winner.
    const [r1, r2] = await Promise.all([
      createItem(
        { userId: "alice", url: "https://race.test/y", title: "One", domain: "race.test" },
        db
      ),
      createItem(
        { userId: "alice", url: "https://race.test/y", title: "Two", domain: "race.test" },
        db
      ),
    ]);
    expect([r1.duplicate, r2.duplicate].sort()).toEqual([false, true]);
    expect(r1.item.id).toBe(r2.item.id);

    const rows = await db
      .select()
      .from(savedItems)
      .where(eq(savedItems.url, "https://race.test/y"));
    expect(rows).toHaveLength(1);
  });

  it("enforces case-insensitive per-user uniqueness for tags and collections", async () => {
    const t1 = await createTag("alice", "  #React ", "#123456", db);
    expect(t1.created).toBe(true);
    expect(t1.tag.name).toBe("React");

    const t2 = await createTag("alice", "react", undefined, db);
    expect(t2.created).toBe(false);
    expect(t2.tag.id).toBe(t1.tag.id);

    const bobTag = await createTag("bob", "React", undefined, db);
    expect(bobTag.created).toBe(true);
    expect(bobTag.tag.id).not.toBe(t1.tag.id);

    const { tag: other } = await createTag("alice", "Next.js", undefined, db);
    await expect(renameTag(other.id, "alice", "REACT", db)).rejects.toBeInstanceOf(ConflictError);
    expect(await renameTag(other.id, "bob", "Renamed", db)).toBeNull();
    expect((await renameTag(other.id, "alice", "NextJS", db))?.name).toBe("NextJS");
    // Case-only rename of the same tag is allowed.
    expect((await renameTag(other.id, "alice", "nextjs", db))?.name).toBe("nextjs");
    await expect(renameTag(other.id, "alice", "  # ", db)).rejects.toBeInstanceOf(ValidationError);
    expect(await deleteTag(other.id, "bob", db)).toBe(false);
    expect(await deleteTag(other.id, "alice", db)).toBe(true);
    expect(await deleteTag(other.id, "alice", db)).toBe(false);

    const c1 = await createCollection(
      "alice",
      { name: "  Backend  ", description: "  stuff  " },
      db
    );
    expect(c1.name).toBe("Backend");
    expect(c1.description).toBe("stuff");
    await expect(createCollection("alice", { name: "backend" }, db)).rejects.toBeInstanceOf(
      ConflictError
    );
    const bobCollection = await createCollection("bob", { name: "Backend" }, db);
    expect(bobCollection.id).not.toBe(c1.id);

    const c2 = await createCollection("alice", { name: "Frontend" }, db);
    await expect(
      updateCollection(c2.id, "alice", { name: "BACKEND" }, db)
    ).rejects.toBeInstanceOf(ConflictError);
    expect(await updateCollection(c2.id, "bob", { name: "Stolen" }, db)).toBeNull();
    const renamed = await updateCollection(c2.id, "alice", {
      name: "frontend",
      description: "new",
    }, db);
    expect(renamed?.name).toBe("frontend");
    expect(renamed?.description).toBe("new");
    expect(await deleteCollection(c2.id, "bob", db)).toBe(false);
    expect(await deleteCollection(c2.id, "alice", db)).toBe(true);
    expect(await deleteCollection(c2.id, "alice", db)).toBe(false);
  });

  it("keeps exactly one note per item and upserts it in place", async () => {
    const { item: aliceItem } = await createItem(
      { userId: "alice", url: "https://a.test/note", title: "A", domain: "a.test" },
      db
    );
    const { item: bobItem } = await createItem(
      { userId: "bob", url: "https://b.test/note", title: "B", domain: "b.test" },
      db
    );

    const n1 = await upsertItemNote(aliceItem.id, "alice", "  first  ", db);
    expect(n1?.content).toBe("first");
    const n2 = await upsertItemNote(aliceItem.id, "alice", "second", db);
    expect(n2?.id).toBe(n1?.id);
    expect(n2?.content).toBe("second");

    expect(await db.select().from(notes).where(eq(notes.itemId, aliceItem.id))).toHaveLength(1);
    await expect(
      db.insert(notes).values({ id: "dup-note", itemId: aliceItem.id, content: "x" })
    ).rejects.toThrow();

    // Bob can neither read nor write the note on Alice's item.
    expect(await upsertItemNote(aliceItem.id, "bob", "hacked", db)).toBeNull();
    expect(await getItemNote(aliceItem.id, "bob", db)).toBeNull();
    expect((await getItemNote(aliceItem.id, "alice", db))?.content).toBe("second");
    expect(await getItemNote(bobItem.id, "bob", db)).toBeNull();

    await expect(
      upsertItemNote(aliceItem.id, "alice", "   ", db)
    ).rejects.toBeInstanceOf(ValidationError);
  });

  it("enforces status/progress lifecycle invariants", async () => {
    expect(applyLifecycle({ status: "INBOX", progress: 0 }, { status: "FINISHED" })).toEqual({
      status: "FINISHED",
      progress: 100,
    });
    expect(applyLifecycle({ status: "IN_PROGRESS", progress: 40 }, { progress: 100 })).toEqual({
      status: "FINISHED",
      progress: 100,
    });
    expect(applyLifecycle({ status: "FINISHED", progress: 100 }, { progress: 50 })).toEqual({
      status: "IN_PROGRESS",
      progress: 50,
    });
    expect(applyLifecycle({ status: "FINISHED", progress: 100 }, { progress: 0 })).toEqual({
      status: "WANT_TO_READ",
      progress: 0,
    });
    expect(applyLifecycle({ status: "FINISHED", progress: 100 }, { status: "ARCHIVED" })).toEqual({
      status: "ARCHIVED",
      progress: 100,
    });
    expect(applyLifecycle({ status: "ARCHIVED", progress: 100 }, { progress: 100 })).toEqual({
      status: "FINISHED",
      progress: 100,
    });
    expect(applyLifecycle({ status: "ARCHIVED", progress: 100 }, { progress: 60 })).toEqual({
      status: "ARCHIVED",
      progress: 60,
    });

    const created = await createItem(
      {
        userId: "alice",
        url: "https://a.test/fin",
        title: "F",
        domain: "a.test",
        status: "FINISHED",
      },
      db
    );
    expect(created.item.progress).toBe(100);

    const reopened = await updateItem(created.item.id, "alice", { progress: 25 }, db);
    expect(reopened?.status).toBe("IN_PROGRESS");
    expect(reopened?.progress).toBe(25);

    const completed = await updateItem(created.item.id, "alice", { status: "FINISHED" }, db);
    expect(completed?.progress).toBe(100);

    const archived = await updateItem(created.item.id, "alice", { status: "ARCHIVED" }, db);
    expect(archived?.status).toBe("ARCHIVED");
    expect(archived?.progress).toBe(100);

    const completedByProgress = await updateItem(created.item.id, "alice", { progress: 100 }, db);
    expect(completedByProgress?.status).toBe("FINISHED");
    expect(completedByProgress?.progress).toBe(100);
  });

  it("search results stay tenant-scoped", async () => {
    await createItem(
      {
        userId: "alice",
        url: "https://a.test/search",
        title: "Rust ownership deep dive",
        domain: "a.test",
      },
      db
    );
    await createItem(
      {
        userId: "bob",
        url: "https://b.test/search",
        title: "Bob secret rust notes",
        domain: "b.test",
        tagNames: ["bobonly"],
      },
      db
    );

    const aliceResults = await searchItems("alice", { query: "rust" }, db);
    expect(aliceResults.map((r) => r.title)).toEqual(["Rust ownership deep dive"]);
    expect(await searchItems("alice", { query: "secret" }, db)).toHaveLength(0);
    expect(
      await searchItems("bob", { query: "rust", status: "INBOX", type: "website" }, db)
    ).toHaveLength(1);

    const bobTags = await getUserTags("bob", db);
    expect(
      await searchItems("alice", { query: "rust", tagId: bobTags[0].id }, db)
    ).toHaveLength(0);
  });
});
