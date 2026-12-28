import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import type { Logger } from "drizzle-orm";
import type { DbClient } from "@/lib/db";
import { createTestDb, createTestUser } from "@/lib/db/test-utils";
import { itemCollections, itemTags, savedItems } from "@/lib/db/schema";
import {
  clampLimit,
  DEFAULT_ITEMS_LIMIT,
  DEFAULT_SEARCH_LIMIT,
  MAX_PAGE_LIMIT,
  normalizeOffset,
} from "@/lib/pagination";
import { escapeLikePattern, extractNoteSnippet, toLikePattern } from "@/lib/search-utils";
import { isOptimizableImageUrl, REMOTE_IMAGE_PATTERNS } from "@/lib/images";
import { createItem, getItems, getStats } from "./items.service";
import { searchItems } from "./search.service";
import {
  DashboardService,
  RecommendationService,
  scoreRecommendationItems,
  selectContinueItems,
  selectQuickWins,
} from "./recommendations.service";
import { createTag } from "./tags.service";
import { createCollection } from "./collections.service";

type NewItemRow = typeof savedItems.$inferInsert;

function makeLogger(): { logger: Logger; queries: string[] } {
  const queries: string[] = [];
  return {
    queries,
    logger: {
      logQuery(query: string) {
        queries.push(query);
      },
    },
  };
}

async function countQueries(queries: string[], fn: () => Promise<unknown>): Promise<number> {
  queries.length = 0;
  await fn();
  return queries.length;
}

let seq = 0;

function baseItem(userId: string, overrides: Partial<NewItemRow> = {}): NewItemRow {
  seq += 1;
  const savedAt = new Date(Date.UTC(2026, 0, 1) + seq * 60_000);
  return {
    id: `item-${seq}-${Math.random().toString(36).slice(2, 8)}`,
    userId,
    url: `https://example.test/${seq}`,
    title: `Item ${seq}`,
    description: "",
    domain: "example.test",
    type: "website",
    status: "INBOX",
    isFavorite: false,
    progress: 0,
    savedAt,
    updatedAt: savedAt,
    ...overrides,
  };
}

async function seedItems(
  db: DbClient,
  userId: string,
  count: number,
  overrides: (index: number) => Partial<NewItemRow> = () => ({})
): Promise<NewItemRow[]> {
  const rows = Array.from({ length: count }, (_, i) => baseItem(userId, overrides(i)));
  await db.insert(savedItems).values(rows);
  return rows;
}

let client: PGlite;
let db: DbClient;
let queries: string[];

beforeEach(async () => {
  const instrumented = makeLogger();
  queries = instrumented.queries;
  ({ client, db } = await createTestDb({ logger: instrumented.logger }));
  await createTestUser(db, "alice");
  await createTestUser(db, "bob");
});

afterEach(async () => {
  await client.close();
});

describe("getItems pagination and SQL-first filtering", () => {
  it("returns pagination metadata, clamps limits and normalizes offsets", async () => {
    const seeded = await seedItems(db, "alice", 5);

    const defaults = await getItems({ userId: "alice" }, db);
    expect(defaults.total).toBe(5);
    expect(defaults.limit).toBe(DEFAULT_ITEMS_LIMIT);
    expect(defaults.offset).toBe(0);
    expect(defaults.items).toHaveLength(5);
    // Default sort: newest savedAt first.
    expect(defaults.items.map((i) => i.id)).toEqual(
      [...seeded].reverse().map((row) => row.id)
    );

    // limit clamps: high -> 100, 0/negative -> 1, fractional truncates.
    expect((await getItems({ userId: "alice", limit: 500 }, db)).limit).toBe(MAX_PAGE_LIMIT);
    expect((await getItems({ userId: "alice", limit: MAX_PAGE_LIMIT }, db)).limit).toBe(100);
    const low = await getItems({ userId: "alice", limit: 0 }, db);
    expect(low.limit).toBe(1);
    expect(low.items).toHaveLength(1);
    expect((await getItems({ userId: "alice", limit: -3 }, db)).limit).toBe(1);
    expect((await getItems({ userId: "alice", limit: 2.9 }, db)).limit).toBe(2);
    // Missing offset defaults to 0.
    const noOffset = await getItems({ userId: "alice", limit: 2 }, db);
    expect(noOffset.offset).toBe(0);

    // offset=0 works (regression: previously treated as falsy / ignored) and
    // explicit pages partition the full result without gaps or duplicates.
    const page1 = await getItems({ userId: "alice", limit: 2, offset: 0 }, db);
    const page2 = await getItems({ userId: "alice", limit: 2, offset: 2 }, db);
    const page3 = await getItems({ userId: "alice", limit: 2, offset: 4 }, db);
    expect(page1.offset).toBe(0);
    expect(page2.offset).toBe(2);
    expect(page3.offset).toBe(4);
    expect(page1.items.map((i) => i.id)).toEqual(defaults.items.slice(0, 2).map((i) => i.id));
    expect(page2.items.map((i) => i.id)).toEqual(defaults.items.slice(2, 4).map((i) => i.id));
    expect(page3.items.map((i) => i.id)).toEqual(defaults.items.slice(4).map((i) => i.id));
    expect(new Set([...page1.items, ...page2.items, ...page3.items].map((i) => i.id)).size).toBe(5);
    for (const page of [page1, page2, page3]) {
      expect(page.total).toBe(5);
      expect(page.limit).toBe(2);
    }

    // Negative offsets normalize to 0; huge offsets yield an empty page with total.
    const negative = await getItems({ userId: "alice", limit: 2, offset: -10 }, db);
    expect(negative.offset).toBe(0);
    expect(negative.items.map((i) => i.id)).toEqual(page1.items.map((i) => i.id));
    const huge = await getItems({ userId: "alice", limit: 2, offset: 1000 }, db);
    expect(huge.items).toEqual([]);
    expect(huge.total).toBe(5);
    expect(huge.offset).toBe(1000);

    // Another user sees nothing.
    const bob = await getItems({ userId: "bob" }, db);
    expect(bob).toEqual({ items: [], total: 0, limit: DEFAULT_ITEMS_LIMIT, offset: 0 });
  });

  it("keeps page boundaries deterministic when sort values tie", async () => {
    const sameTime = new Date("2026-02-01T00:00:00Z");
    await seedItems(db, "alice", 7, (i) => ({
      savedAt: sameTime,
      updatedAt: sameTime,
      title: `Tie ${i}`,
    }));

    const full = await getItems({ userId: "alice", limit: 100, sortBy: "title", sortOrder: "asc" }, db);
    const expected = [...full.items.map((i) => i.id)].sort();
    expect(full.items.map((i) => i.title)).toEqual(
      [...full.items.map((i) => i.title)].sort()
    );

    const collected: string[] = [];
    for (let offset = 0; offset < 7; offset += 3) {
      const page = await getItems(
        { userId: "alice", limit: 3, offset, sortBy: "title", sortOrder: "asc" },
        db
      );
      expect(page.total).toBe(7);
      collected.push(...page.items.map((i) => i.id));
    }
    expect(collected).toHaveLength(7);
    expect(new Set(collected).size).toBe(7);
    // Same ties always resolve in the same order across requests.
    const again = await getItems({ userId: "alice", limit: 100, sortBy: "title", sortOrder: "asc" }, db);
    expect(again.items.map((i) => i.id)).toEqual(full.items.map((i) => i.id));
    expect(expected).toHaveLength(7);
  });

  it("applies tag and collection filters before LIMIT and reports filtered totals", async () => {
    const { tag: rare } = await createTag("alice", "rare", undefined, db);
    const { tag: extra } = await createTag("alice", "extra", undefined, db);
    const reading = await createCollection("alice", { name: "Reading" }, db);

    // Older items carry the filters; newer items do not. If filtering ran
    // after LIMIT, a small page would return only untagged newer rows.
    const older = await seedItems(db, "alice", 4, (i) => ({ title: `Old ${i}` }));
    await seedItems(db, "alice", 12, (i) => ({ title: `New ${i}` }));

    await db.insert(itemTags).values([
      { itemId: older[0].id, tagId: rare.id },
      { itemId: older[0].id, tagId: extra.id }, // two tags: must not duplicate the row
      { itemId: older[1].id, tagId: rare.id },
      { itemId: older[2].id, tagId: rare.id },
      { itemId: older[3].id, tagId: extra.id },
    ]);
    await db.insert(itemCollections).values([
      { itemId: older[0].id, collectionId: reading.id },
      { itemId: older[2].id, collectionId: reading.id },
    ]);

    const byTagPage1 = await getItems({ userId: "alice", tagId: rare.id, limit: 2, offset: 0 }, db);
    expect(byTagPage1.total).toBe(3);
    expect(byTagPage1.limit).toBe(2);
    expect(byTagPage1.items.map((i) => i.id)).toEqual([older[2].id, older[1].id]);
    expect(byTagPage1.items[0].tags.map((t) => t.id)).toEqual([rare.id]);

    const byTagPage2 = await getItems({ userId: "alice", tagId: rare.id, limit: 2, offset: 2 }, db);
    expect(byTagPage2.total).toBe(3);
    expect(byTagPage2.items.map((i) => i.id)).toEqual([older[0].id]);
    // Item with two tags appears once in the total and page, with both tags hydrated.
    expect(byTagPage2.items[0].tags.map((t) => t.id).sort()).toEqual(
      [rare.id, extra.id].sort()
    );

    const byCollection = await getItems(
      { userId: "alice", collectionId: reading.id, limit: 1 },
      db
    );
    expect(byCollection.total).toBe(2);
    expect(byCollection.items.map((i) => i.id)).toEqual([older[2].id]);
    expect(byCollection.items[0].collections.map((c) => c.id)).toEqual([reading.id]);

    // Combined filters intersect.
    const combined = await getItems(
      { userId: "alice", tagId: rare.id, collectionId: reading.id, limit: 10 },
      db
    );
    expect(combined.total).toBe(2);
    expect(combined.items.map((i) => i.id)).toEqual([older[2].id, older[0].id]);

    // Unmatched tag yields an empty page with zero total.
    expect(await getItems({ userId: "alice", tagId: "missing-tag" }, db)).toEqual({
      items: [],
      total: 0,
      limit: DEFAULT_ITEMS_LIMIT,
      offset: 0,
    });

    // Another user's tag/collection ids never match (owner-scoped EXISTS).
    const { tag: bobTag } = await createTag("bob", "rare", undefined, db);
    const bobCollection = await createCollection("bob", { name: "Reading" }, db);
    expect((await getItems({ userId: "alice", tagId: bobTag.id }, db)).total).toBe(0);
    expect(
      (await getItems({ userId: "alice", collectionId: bobCollection.id }, db)).total
    ).toBe(0);
  });

  it("filters by status, favorite, type, domain, progress and search before LIMIT", async () => {
    const seeded = await seedItems(db, "alice", 7, (i) => {
      switch (i) {
        case 0:
          return {
            title: "Alpha repo",
            status: "INBOX",
            isFavorite: true,
            type: "github",
            domain: "github.com",
          };
        case 1:
          return { title: "Beta article", status: "INBOX", type: "article", domain: "blog.test" };
        case 2:
          return {
            title: "Gamma in progress",
            status: "IN_PROGRESS",
            progress: 10,
            isFavorite: true,
            type: "youtube",
            domain: "youtube.com",
          };
        case 3:
          return {
            title: "Delta partial",
            status: "WANT_TO_READ",
            progress: 25,
            domain: "delta.test",
          };
        case 4:
          return { title: "Epsilon started", status: "IN_PROGRESS", progress: 0 };
        case 5:
          return {
            title: "Zeta finished",
            status: "FINISHED",
            progress: 100,
            isFavorite: true,
          };
        default:
          return {
            title: "Eta archived",
            status: "ARCHIVED",
            progress: 40,
            isFavorite: true,
          };
      }
    });
    const [alpha, beta, gamma, delta, epsilon, zeta, eta] = seeded;

    const favorites = await getItems({ userId: "alice", isFavorite: true, limit: 2 }, db);
    expect(favorites.total).toBe(4);
    expect(favorites.items.map((i) => i.id)).toEqual([eta.id, zeta.id]);

    const notFavorite = await getItems({ userId: "alice", isFavorite: false, limit: 1 }, db);
    expect(notFavorite.total).toBe(3);
    expect(notFavorite.items.map((i) => i.id)).toEqual([epsilon.id]);

    const inbox = await getItems({ userId: "alice", status: "INBOX", limit: 1 }, db);
    expect(inbox.total).toBe(2);
    expect(inbox.items.map((i) => i.id)).toEqual([beta.id]);

    const inProgress = await getItems({ userId: "alice", inProgress: true, limit: 10 }, db);
    expect(inProgress.total).toBe(3);
    expect(inProgress.items.map((i) => i.id).sort()).toEqual(
      [gamma.id, delta.id, epsilon.id].sort()
    );

    const github = await getItems({ userId: "alice", type: "github", limit: 10 }, db);
    expect(github.total).toBe(1);
    expect(github.items.map((i) => i.id)).toEqual([alpha.id]);

    const domain = await getItems({ userId: "alice", domain: "delta.test", limit: 1 }, db);
    expect(domain.total).toBe(1);
    expect(domain.items.map((i) => i.id)).toEqual([delta.id]);

    // Combined filters: favorites + active + type.
    const combined = await getItems(
      { userId: "alice", isFavorite: true, status: "IN_PROGRESS", type: "youtube", limit: 1 },
      db
    );
    expect(combined.total).toBe(1);
    expect(combined.items.map((i) => i.id)).toEqual([gamma.id]);

    // SQL-level free-text search (case-insensitive) before LIMIT.
    const searchLower = await getItems({ userId: "alice", search: "GAMMA", limit: 1 }, db);
    expect(searchLower.total).toBe(1);
    expect(searchLower.items.map((i) => i.id)).toEqual([gamma.id]);
    const searchDomain = await getItems({ userId: "alice", search: "blog.test", limit: 5 }, db);
    expect(searchDomain.items.map((i) => i.id)).toEqual([beta.id]);
    // LIKE wildcards in search are matched literally.
    const searchWildcard = await getItems({ userId: "alice", search: "%" }, db);
    expect(searchWildcard.total).toBe(0);

    // Sorting works for title (asc/desc) and progress.
    const titleAsc = await getItems(
      { userId: "alice", sortBy: "title", sortOrder: "asc", limit: 3 },
      db
    );
    expect(titleAsc.items.map((i) => i.title)).toEqual([
      "Alpha repo",
      "Beta article",
      "Delta partial",
    ]);
    const progressDesc = await getItems(
      { userId: "alice", sortBy: "progress", sortOrder: "desc", limit: 2 },
      db
    );
    expect(progressDesc.items.map((i) => i.progress)).toEqual([100, 40]);
  });
});

describe("getStats aggregate query", () => {
  it("computes every counter in one SQL query, scoped to the owner", async () => {
    await createTag("alice", "one", undefined, db);
    await createTag("alice", "two", undefined, db);
    await createCollection("alice", { name: "Col" }, db);
    await createTag("bob", "bob-tag", undefined, db);
    await createCollection("bob", { name: "Bob Col" }, db);

    await seedItems(db, "alice", 7, (i) => {
      switch (i) {
        case 0:
          return { status: "INBOX", isFavorite: true };
        case 1:
          return { status: "INBOX", isFavorite: false };
        case 2:
          return { status: "IN_PROGRESS", progress: 10, isFavorite: true };
        case 3:
          return { status: "WANT_TO_READ", progress: 25 };
        case 4:
          return { status: "IN_PROGRESS", progress: 0 };
        case 5:
          return { status: "FINISHED", progress: 100, isFavorite: true };
        default:
          return { status: "ARCHIVED", progress: 40, isFavorite: true };
      }
    });
    await seedItems(db, "bob", 1, () => ({ status: "INBOX", isFavorite: true }));

    const aliceStats = await getStats("alice", db);
    expect(aliceStats).toEqual({
      inbox: 2,
      continue: 3,
      favorites: 4,
      collections: 1,
      tags: 2,
      archive: 1,
      total: 7,
    });
    expect(await getStats("bob", db)).toEqual({
      inbox: 1,
      continue: 0,
      favorites: 1,
      collections: 1,
      tags: 1,
      archive: 0,
      total: 1,
    });

    // Exactly one statement per call, regardless of library size.
    queries.length = 0;
    await getStats("alice", db);
    expect(queries.length).toBe(1);

    await createTestUser(db, "carol");
    expect(await getStats("carol", db)).toEqual({
      inbox: 0,
      continue: 0,
      favorites: 0,
      collections: 0,
      tags: 0,
      archive: 0,
      total: 0,
    });
  });
});

describe("searchItems DB-level search", () => {
  it("scores matches in SQL by source weight and hydrates only the page", async () => {
    const { tag: quantumTag } = await createTag("alice", "quantum", undefined, db);
    const quantumCollection = await createCollection("alice", { name: "Quantum Computing" }, db);

    const mk = (url: string, extra: Partial<Parameters<typeof createItem>[0]> = {}) =>
      createItem(
        { userId: "alice", url, title: "Plain title", domain: "plain.test", ...extra },
        db
      );

    const titleItem = (await mk("https://plain.test/title", { title: "Quantum Mechanics Notes" })).item;
    const tagItem = (
      await mk("https://plain.test/tag", { tagIds: [quantumTag.id] })
    ).item;
    const collectionItem = (
      await mk("https://plain.test/col", { collectionIds: [quantumCollection.id] })
    ).item;
    const domainItem = (await mk("https://quantum.example/site", { domain: "quantum.example" })).item;
    const noteItem = (
      await mk("https://plain.test/note", { title: "Plain title", note: "My Quantum thoughts" })
    ).item;
    const descriptionItem = (
      await mk("https://plain.test/desc", { description: "A quantum primer" })
    ).item;
    await mk("https://plain.test/none", { title: "Gardening", description: "plants" });

    const results = await searchItems("alice", { query: "QUANTUM" }, db);
    expect(results.map((r) => r.id)).toEqual([
      titleItem.id,
      tagItem.id,
      collectionItem.id,
      domainItem.id,
      noteItem.id,
      descriptionItem.id,
    ]);
    expect(results.map((r) => r.matchScore)).toEqual([15, 10, 8, 6, 5, 3]);
    // Hydrated details are present on each result.
    expect(results[1].tags.map((t) => t.name)).toEqual(["quantum"]);
    expect(results[2].collections.map((c) => c.name)).toEqual(["Quantum Computing"]);
    expect(results[4].notes?.map((n) => n.content)).toEqual(["My Quantum thoughts"]);
    expect(results[0].matchSnippet).toBeUndefined();

    // LIMIT applies in SQL before hydration: only the top 2 are returned.
    const top2 = await searchItems("alice", { query: "quantum", limit: 2 }, db);
    expect(top2.map((r) => r.id)).toEqual([titleItem.id, tagItem.id]);

    // A query that matches nothing does not fetch details.
    expect(await searchItems("alice", { query: "nonexistentterm" }, db)).toEqual([]);
    // Bob cannot see Alice's matches even with the same query.
    expect(await searchItems("bob", { query: "quantum" }, db)).toEqual([]);
  });

  it("defaults to 50 results and clamps limit to 1..100", async () => {
    const seeded = await seedItems(db, "alice", 120, (i) => ({
      title: `Bulksearch item ${String(i).padStart(3, "0")}`,
    }));

    expect((await searchItems("alice", { query: "bulksearch" }, db)).length).toBe(
      DEFAULT_SEARCH_LIMIT
    );
    expect((await searchItems("alice", { query: "bulksearch", limit: 500 }, db)).length).toBe(100);
    expect((await searchItems("alice", { query: "bulksearch", limit: 0 }, db)).length).toBe(1);
    expect((await searchItems("alice", { query: "bulksearch", limit: -10 }, db)).length).toBe(1);
    expect((await searchItems("alice", { query: "bulksearch", limit: 7 }, db)).length).toBe(7);

    // No-query path is also limited and newest-first, with full hydrated shape.
    const noQuery = await searchItems("alice", { limit: 500 }, db);
    expect(noQuery).toHaveLength(100);
    expect(noQuery[0].id).toBe(seeded[119].id);
    expect(noQuery[0].matchScore).toBe(0);
    expect(noQuery[0].tags).toEqual([]);
    expect(noQuery[0].collections).toEqual([]);
    expect(noQuery[0].notes).toEqual([]);
    expect((await searchItems("alice", {}, db)).length).toBe(DEFAULT_SEARCH_LIMIT);
  });

  it("matches notes in SQL, preserves source casing in snippets and keeps notes tenant-scoped", async () => {
    const { item } = await createItem(
      {
        userId: "alice",
        url: "https://notes.test/1",
        title: "Untitled",
        domain: "notes.test",
        note: "Remember the Redis Persistence configuration details for production.",
      },
      db
    );
    await createItem(
      {
        userId: "bob",
        url: "https://bob.test/1",
        title: "Bob's memo",
        domain: "bob.test",
        note: "Secret redis cluster topology",
      },
      db
    );

    const aliceResults = await searchItems("alice", { query: "redis" }, db);
    expect(aliceResults.map((r) => r.id)).toEqual([item.id]);
    expect(aliceResults[0].matchScore).toBe(5);
    expect(aliceResults[0].notes?.[0].content).toBe(
      "Remember the Redis Persistence configuration details for production."
    );
    // Snippet keeps the note's original capitalization.
    expect(aliceResults[0].matchSnippet).toContain('Note: "...');
    expect(aliceResults[0].matchSnippet).toContain("Redis Persistence");
    expect(aliceResults[0].matchSnippet).not.toContain("redis");

    // Bob only finds his own note; Alice never sees Bob's note content.
    const bobResults = await searchItems("bob", { query: "redis" }, db);
    expect(bobResults.map((r) => r.title)).toEqual(["Bob's memo"]);
    expect(bobResults[0].matchSnippet).toContain("redis cluster topology");
    expect(await searchItems("alice", { query: "topology" }, db)).toEqual([]);
  });

  it("escapes LIKE wildcards so %, _ and \\ match literally", async () => {
    await seedItems(db, "alice", 3, (i) => {
      if (i === 0) return { title: "100% Pure", domain: "pct.test", url: "https://pct.test/1" };
      if (i === 1) return { title: "snake_case", domain: "under.test", url: "https://under.test/1" };
      return { title: "Plain title", domain: "plain.test", url: "https://plain.test/1" };
    });

    expect((await searchItems("alice", { query: "%" }, db)).map((r) => r.title)).toEqual([
      "100% Pure",
    ]);
    expect((await searchItems("alice", { query: "_" }, db)).map((r) => r.title)).toEqual([
      "snake_case",
    ]);
    const listed = await getItems({ userId: "alice", search: "%" }, db);
    expect(listed.total).toBe(1);
    expect(listed.items[0].title).toBe("100% Pure");
  });

  it("filters by tag/collection in SQL before LIMIT, owner-scoped, in both query paths", async () => {
    const { tag: rare } = await createTag("alice", "rare-search", undefined, db);
    const col = await createCollection("alice", { name: "Search Col" }, db);

    // Older tagged items match "needle"; newer untagged items also match.
    // A small LIMIT must still return the tagged items.
    const tagged = await seedItems(db, "alice", 3, (i) => ({
      title: `Needle tagged ${i}`,
    }));
    await seedItems(db, "alice", 10, (i) => ({ title: `Needle untagged ${i}` }));

    await db.insert(itemTags).values(tagged.map((row) => ({ itemId: row.id, tagId: rare.id })));
    await db.insert(itemCollections).values([
      { itemId: tagged[0].id, collectionId: col.id },
      { itemId: tagged[2].id, collectionId: col.id },
    ]);

    const byTag = await searchItems("alice", { query: "needle", tagId: rare.id, limit: 2 }, db);
    expect(byTag).toHaveLength(2);
    expect(byTag.map((r) => r.id)).toEqual([tagged[2].id, tagged[1].id]);
    expect(byTag.every((r) => r.tags.some((t) => t.id === rare.id))).toBe(true);

    const byCollection = await searchItems(
      "alice",
      { query: "needle", collectionId: col.id, limit: 5 },
      db
    );
    expect(byCollection.map((r) => r.id)).toEqual([tagged[2].id, tagged[0].id]);

    // The no-query search path filters in SQL as well.
    const noQuery = await searchItems("alice", { tagId: rare.id, limit: 2 }, db);
    expect(noQuery).toHaveLength(2);
    expect(noQuery.every((r) => r.tags.some((t) => t.id === rare.id))).toBe(true);

    // Combined with scalar filters.
    expect(
      await searchItems("alice", { query: "needle", status: "ARCHIVED" }, db)
    ).toEqual([]);
    expect(
      await searchItems("alice", { query: "needle", type: "website", isFavorite: false, limit: 100 }, db)
    ).toHaveLength(13);

    // Another user's tag/collection filters never match Alice's items.
    const { tag: bobTag } = await createTag("bob", "bob-tag", undefined, db);
    const bobCollection = await createCollection("bob", { name: "Bob Col" }, db);
    expect(await searchItems("alice", { query: "needle", tagId: bobTag.id }, db)).toEqual([]);
    expect(
      await searchItems("alice", { query: "needle", collectionId: bobCollection.id }, db)
    ).toEqual([]);
    expect(await searchItems("alice", { tagId: bobTag.id }, db)).toEqual([]);
  });
});

describe("query-count sanity (constant queries regardless of library size)", () => {
  async function seedPerfItems(count: number, tagId: string, collectionId: string) {
    const rows = await seedItems(db, "alice", count, (i) => ({
      title: `Perf needle ${count}-${i}`,
      duration: 5,
      status: i % 3 === 0 ? "IN_PROGRESS" : "INBOX",
      progress: i % 3 === 0 ? 25 : 0,
    }));
    await db.insert(itemTags).values(rows.map((row) => ({ itemId: row.id, tagId })));
    await db
      .insert(itemCollections)
      .values(rows.map((row) => ({ itemId: row.id, collectionId })));
  }

  it("getItems, getStats, searchItems and the dashboard run a fixed number of queries", async () => {
    const { tag } = await createTag("alice", "perf-tag", undefined, db);
    const col = await createCollection("alice", { name: "Perf Col" }, db);

    await seedPerfItems(5, tag.id, col.id);

    const small = {
      getItems: await countQueries(queries, () =>
        getItems({ userId: "alice", tagId: tag.id, collectionId: col.id, limit: 3 }, db)
      ),
      getItemsPlain: await countQueries(queries, () =>
        getItems({ userId: "alice", limit: 3, offset: 0 }, db)
      ),
      getStats: await countQueries(queries, () => getStats("alice", db)),
      search: await countQueries(queries, () =>
        searchItems("alice", { query: "needle", limit: 10 }, db)
      ),
      searchNoQuery: await countQueries(queries, () =>
        searchItems("alice", { limit: 10 }, db)
      ),
      dashboard: await countQueries(queries, () =>
        DashboardService.getDashboardData("alice", undefined, db)
      ),
      quickWins: await countQueries(queries, () =>
        RecommendationService.getQuickWins("alice", 4, db)
      ),
      continueConsuming: await countQueries(queries, () =>
        RecommendationService.getContinueConsuming("alice", 4, db)
      ),
    };

    // Sanity bounds: no N+1 queries.
    expect(small.getItems).toBe(4); // count + page + tag hydrate + collection hydrate
    expect(small.getItemsPlain).toBe(4);
    expect(small.getStats).toBe(1);
    expect(small.search).toBe(4); // search + tag hydrate + collection hydrate + notes
    expect(small.searchNoQuery).toBe(4);
    expect(small.dashboard).toBe(4); // items + tags + collections + stats
    expect(small.quickWins).toBe(4);
    expect(small.continueConsuming).toBe(4);

    // Grow the library 10x: every call must run the exact same number of queries.
    await seedPerfItems(45, tag.id, col.id);

    const large = {
      getItems: await countQueries(queries, () =>
        getItems({ userId: "alice", tagId: tag.id, collectionId: col.id, limit: 3 }, db)
      ),
      getItemsPlain: await countQueries(queries, () =>
        getItems({ userId: "alice", limit: 3, offset: 0 }, db)
      ),
      getStats: await countQueries(queries, () => getStats("alice", db)),
      search: await countQueries(queries, () =>
        searchItems("alice", { query: "needle", limit: 10 }, db)
      ),
      searchNoQuery: await countQueries(queries, () =>
        searchItems("alice", { limit: 10 }, db)
      ),
      dashboard: await countQueries(queries, () =>
        DashboardService.getDashboardData("alice", undefined, db)
      ),
      quickWins: await countQueries(queries, () =>
        RecommendationService.getQuickWins("alice", 4, db)
      ),
      continueConsuming: await countQueries(queries, () =>
        RecommendationService.getContinueConsuming("alice", 4, db)
      ),
    };

    expect(large).toEqual(small);

    // Large-library results are still correct paginated totals.
    const page = await getItems(
      { userId: "alice", tagId: tag.id, collectionId: col.id, limit: 3, offset: 0 },
      db
    );
    expect(page.total).toBe(50);
    expect(page.items).toHaveLength(3);
    expect(page.items.every((i) => i.tags.some((t) => t.id === tag.id))).toBe(true);
  });

  it("creates many new tags for an item in a constant number of queries", async () => {
    const one = await countQueries(queries, () =>
      createItem(
        {
          userId: "alice",
          url: "https://tags.test/1",
          title: "One tag",
          domain: "tags.test",
          tagNames: ["solo"],
        },
        db
      )
    );
    const manyNames = ["Alpha", "Beta", "Gamma", "Delta", "Epsilon", "Zeta", "Eta", "Theta"];
    const many = await countQueries(queries, () =>
      createItem(
        {
          userId: "alice",
          url: "https://tags.test/2",
          title: "Many tags",
          domain: "tags.test",
          // Duplicates (case-insensitive / prefix #) collapse into the same 8 tags.
          tagNames: [...manyNames, "#alpha", " beta ", "ALPHA"],
        },
        db
      )
    );
    expect(many).toBe(one);
    expect(many).toBeLessThanOrEqual(12);

    const { items } = await getItems({ userId: "alice", sortBy: "title", sortOrder: "asc" }, db);
    expect(items).toHaveLength(2);
    const manyItem = items.find((i) => i.title === "Many tags");
    expect(manyItem?.tags.map((t) => t.name).sort()).toEqual(
      [...manyNames].sort()
    );
    const oneItem = items.find((i) => i.title === "One tag");
    expect(oneItem?.tags.map((t) => t.name)).toEqual(["solo"]);
  });
});

describe("dashboard assembly", () => {
  it("derives continue, quick wins, recommendations and recent from one library fetch", async () => {
    const { tag: shared } = await createTag("alice", "shared", undefined, db);

    const seeded = await seedItems(db, "alice", 7, (i) => {
      switch (i) {
        case 0:
          return {
            title: "Older favorite",
            isFavorite: true,
          };
        case 1:
          return {
            title: "Quick read",
            duration: 5,
            status: "INBOX",
          };
        case 2:
          return {
            title: "In progress",
            status: "IN_PROGRESS",
            progress: 40,
            duration: 10,
            isFavorite: true,
          };
        case 3:
          return {
            title: "Partial wanted",
            status: "WANT_TO_READ",
            progress: 20,
            duration: 30,
          };
        case 4:
          return {
            title: "Long read",
            status: "INBOX",
            duration: 60,
          };
        case 5:
          return {
            title: "Finished quick",
            status: "FINISHED",
            progress: 100,
            duration: 5,
            isFavorite: true,
          };
        default:
          return {
            title: "Archived quick",
            status: "ARCHIVED",
            progress: 50,
            duration: 5,
            isFavorite: true,
          };
      }
    });
    const [olderFavorite, quickRead, inProgress, partialWanted, longRead, finished, archived] =
      seeded;
    // Tag affinity: two active items share the tag.
    await db.insert(itemTags).values([
      { itemId: olderFavorite.id, tagId: shared.id },
      { itemId: quickRead.id, tagId: shared.id },
    ]);

    const dashboard = await DashboardService.getDashboardData(
      "alice",
      { continue: 2, quickWins: 2, recommendations: 3, recent: 3 },
      db
    );

    expect(dashboard.recentItems.map((i) => i.id)).toEqual([archived.id, finished.id, longRead.id]);
    // Continue excludes archived/finished and orders newest-first.
    expect(dashboard.continueItems.map((i) => i.id)).toEqual([partialWanted.id, inProgress.id]);
    // Quick wins: active + duration 1..15, newest-first.
    expect(dashboard.quickWins.map((i) => i.id)).toEqual([inProgress.id, quickRead.id]);
    // Recommendations exclude finished/archived and prefer in-progress/favorite/tag affinity.
    expect(dashboard.recommendations).toHaveLength(3);
    expect(dashboard.recommendations[0].id).toBe(inProgress.id);
    expect(
      dashboard.recommendations.every(
        (i) => i.status !== "FINISHED" && i.status !== "ARCHIVED"
      )
    ).toBe(true);
    expect(dashboard.recommendations.map((i) => i.id)).not.toContain(finished.id);
    expect(dashboard.recommendations.map((i) => i.id)).not.toContain(archived.id);
    // Stats match a direct aggregate call.
    expect(dashboard.stats).toEqual(await getStats("alice", db));
    expect(dashboard.stats.total).toBe(7);
  });

  it("pure selectors clamp limits and filter inactive items", () => {
    const items = [
      { id: "1", status: "IN_PROGRESS", progress: 10, duration: 5 },
      { id: "2", status: "INBOX", progress: 0, duration: 10 },
      { id: "3", status: "ARCHIVED", progress: 30, duration: 5 },
      { id: "4", status: "FINISHED", progress: 100, duration: 5 },
      { id: "5", status: "WANT_TO_READ", progress: 50, duration: 20 },
      { id: "6", status: "INBOX", progress: 0, duration: 0 },
      { id: "7", status: "INBOX", progress: 0, duration: null },
    ].map((item) => ({
      ...item,
      isFavorite: false,
      savedAt: new Date(),
      tags: [],
      collections: [],
    })) as unknown as Parameters<typeof scoreRecommendationItems>[0];

    // Archived/finished items never land in continue (even with partial progress).
    expect(selectContinueItems(items, 10).map((i) => i.id)).toEqual(["1", "5"]);
    expect(selectContinueItems(items, 0).map((i) => i.id)).toEqual(["1"]);
    expect(selectContinueItems(items, 500)).toHaveLength(2);
    expect(selectQuickWins(items, 10).map((i) => i.id)).toEqual(["1", "2"]);
    expect(selectQuickWins(items, 0).map((i) => i.id)).toEqual(["1"]);

    const scored = scoreRecommendationItems(items, 100);
    expect(scored.map((i) => i.id)).not.toContain("3");
    expect(scored.map((i) => i.id)).not.toContain("4");
    expect(scoreRecommendationItems(items, 0)).toHaveLength(1);
  });
});

describe("pagination, search and image helpers", () => {
  it("clampLimit clamps to 1..100 with defaults", () => {
    expect(clampLimit(undefined)).toBe(25);
    expect(clampLimit(null)).toBe(25);
    expect(clampLimit(Number.NaN)).toBe(25);
    expect(clampLimit(Infinity, 50)).toBe(50);
    expect(clampLimit(undefined, 50)).toBe(50);
    expect(clampLimit(0)).toBe(1);
    expect(clampLimit(-10)).toBe(1);
    expect(clampLimit(100)).toBe(100);
    expect(clampLimit(101)).toBe(100);
    expect(clampLimit(99999)).toBe(100);
    expect(clampLimit(12.9)).toBe(12);
  });

  it("normalizeOffset floors at zero", () => {
    expect(normalizeOffset(undefined)).toBe(0);
    expect(normalizeOffset(null)).toBe(0);
    expect(normalizeOffset(Number.NaN)).toBe(0);
    expect(normalizeOffset(-5)).toBe(0);
    expect(normalizeOffset(0)).toBe(0);
    expect(normalizeOffset(15)).toBe(15);
    expect(normalizeOffset(15.8)).toBe(15);
  });

  it("escapes LIKE wildcards and extracts case-preserving note snippets", () => {
    expect(escapeLikePattern("100% of_them\\now")).toBe("100\\% of\\_them\\\\now");
    expect(toLikePattern("50%")).toBe("%50\\%%");
    expect(escapeLikePattern("plain")).toBe("plain");

    expect(
      extractNoteSnippet("The Redis Persistence details are important", ["redis"])
    ).toContain("Redis Persistence");
    expect(extractNoteSnippet("The Redis Persistence details are important", ["redis"])).not.toContain(
      "redis Persistence"
    );
    expect(extractNoteSnippet("CaseSensitive Token Here", ["token"])).toContain(
      "Token Here"
    );
    expect(extractNoteSnippet("nothing matches", ["zzz"])).toBeUndefined();
    expect(extractNoteSnippet("anything", [""])).toBeUndefined();

    const long = `${"a".repeat(40)}Needle${"b".repeat(60)}`;
    const snippet = extractNoteSnippet(long, ["needle"]);
    expect(snippet).toBeDefined();
    expect(snippet).toContain("Needle");
    expect(snippet?.startsWith("Note: \"...")).toBe(true);
    expect(snippet?.endsWith("...\"")).toBe(true);
  });

  it("isOptimizableImageUrl only allows https hosts/paths from the allowlist", () => {
    expect(REMOTE_IMAGE_PATTERNS.length).toBeGreaterThan(0);

    expect(isOptimizableImageUrl("https://images.unsplash.com/photo-123?w=800")).toBe(true);
    expect(isOptimizableImageUrl("https://www.google.com/s2/favicons?domain=github.com")).toBe(true);
    expect(isOptimizableImageUrl("https://i.ytimg.com/vi/abc/hqdefault.jpg")).toBe(true);
    expect(isOptimizableImageUrl("https://opengraph.githubassets.com/abc/repo")).toBe(true);
    expect(isOptimizableImageUrl("https://external-preview.redd.it/abc.jpg")).toBe(true);

    // Wrong protocol, unknown host, path mismatch, look-alike hosts and junk.
    expect(isOptimizableImageUrl("http://images.unsplash.com/photo-123")).toBe(false);
    expect(isOptimizableImageUrl("https://evil.example/thumb.jpg")).toBe(false);
    expect(isOptimizableImageUrl("https://www.google.com/recaptcha/logo.png")).toBe(false);
    expect(isOptimizableImageUrl("https://images.unsplash.com.evil.example/x.jpg")).toBe(false);
    expect(isOptimizableImageUrl("https://www.google.com.evil.example/s2/favicons")).toBe(false);
    expect(isOptimizableImageUrl("javascript:alert(1)")).toBe(false);
    expect(isOptimizableImageUrl("not a url")).toBe(false);
    expect(isOptimizableImageUrl("")).toBe(false);
    expect(isOptimizableImageUrl(null)).toBe(false);
    expect(isOptimizableImageUrl(undefined)).toBe(false);
  });
});
