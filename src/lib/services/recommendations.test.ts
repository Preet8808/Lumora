import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import type { DbClient } from "@/lib/db";
import { createTestDb, createTestUser } from "@/lib/db/test-utils";
import { createItem, getItemById, updateItem } from "./items.service";
import {
  DashboardService,
  RecommendationService,
  scoreRecommendationItems,
  selectQuickWins,
} from "./recommendations.service";

let client: PGlite;
let db: DbClient;

beforeEach(async () => {
  ({ client, db } = await createTestDb());
  await createTestUser(db, "alice");
});

afterEach(async () => {
  await client.close();
});

async function addItem(
  overrides: Partial<Parameters<typeof createItem>[0]> & { url: string; title: string }
) {
  const { item } = await createItem(
    {
      userId: "alice",
      domain: "example.test",
      type: "website",
      ...overrides,
    },
    db
  );
  return item;
}

describe("Quick Wins exclude estimated reading times", () => {
  it("selectQuickWins keeps only known durations within 15 minutes", async () => {
    const known = await addItem({ url: "https://example.test/known", title: "Known 5", duration: 5 });
    const estimated = await addItem({
      url: "https://example.test/est",
      title: "Estimate 5",
      duration: 5,
      durationIsEstimate: true,
    });
    const long = await addItem({ url: "https://example.test/long", title: "Long", duration: 20 });
    const unknown = await addItem({ url: "https://example.test/unknown", title: "Unknown" });
    const finished = await addItem({
      url: "https://example.test/finished",
      title: "Finished",
      duration: 5,
      status: "FINISHED",
    });

    expect(estimated.duration).toBe(5);
    expect(estimated.durationIsEstimate).toBe(true);
    expect(unknown.duration).toBeNull();
    expect(unknown.durationIsEstimate).toBe(false);

    const selected = selectQuickWins([known, estimated, long, unknown, finished], 10);
    expect(selected.map((i) => i.id)).toEqual([known.id]);

    // SQL path used by the dashboard/recommendation service applies the same rule.
    const quickWins = await RecommendationService.getQuickWins("alice", 10, db);
    expect(quickWins.map((i) => i.id)).toEqual([known.id]);
  });

  it("does not award the quick-read recommendation bonus to estimates", async () => {
    const estimated = await addItem({
      url: "https://example.test/est",
      title: "Estimate",
      duration: 5,
      durationIsEstimate: true,
    });
    const known = await addItem({
      url: "https://example.test/known",
      title: "Known",
      duration: 5,
    });
    // Give the known item an equal recency so only the quick-win bonus differs.
    const now = Date.now();
    const estItem = (await getItemById(estimated.id, "alice", db))!;
    const knownItem = (await getItemById(known.id, "alice", db))!;
    const olderEst = { ...estItem, savedAt: new Date(now - 60_000) };
    const newerKnown = { ...knownItem, savedAt: new Date(now - 30_000) };

    const ranked = scoreRecommendationItems([olderEst, newerKnown], 10);
    expect(ranked.map((i) => i.id)).toEqual([known.id, estimated.id]);
  });

  it("clears the estimate flag when the user sets an explicit duration", async () => {
    const item = await addItem({
      url: "https://example.test/article",
      title: "Article",
      duration: 8,
      durationIsEstimate: true,
    });

    expect((await RecommendationService.getQuickWins("alice", 10, db)).length).toBe(0);

    // Editing another field preserves the estimate flag.
    await updateItem(item.id, "alice", { title: "Article (edited)" }, db);
    expect((await RecommendationService.getQuickWins("alice", 10, db)).length).toBe(0);

    // Supplying a real duration is a user-confirmed length, so it becomes a quick win.
    await updateItem(item.id, "alice", { duration: 8 }, db);
    const updated = await getItemById(item.id, "alice", db);
    expect(updated?.duration).toBe(8);
    expect(updated?.durationIsEstimate).toBe(false);
    expect((await RecommendationService.getQuickWins("alice", 10, db)).map((i) => i.id)).toEqual([
      item.id,
    ]);
  });

  it("dashboard data uses the same exclusion rules", async () => {
    const known = await addItem({ url: "https://example.test/k", title: "Known", duration: 7 });
    await addItem({
      url: "https://example.test/e",
      title: "Estimate",
      duration: 7,
      durationIsEstimate: true,
    });

    const data = await DashboardService.getDashboardData("alice", {}, db);
    expect(data.quickWins.map((i) => i.id)).toEqual([known.id]);
  });
});
