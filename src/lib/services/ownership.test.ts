import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import type { DbClient } from "@/lib/db";
import { createTestDb, createTestUser } from "@/lib/db/test-utils";
import { collections, savedItems, tags } from "@/lib/db/schema";
import {
  assertOwnedCollectionIds,
  assertOwnedItemIds,
  assertOwnedTagIds,
} from "./ownership";
import { ValidationError } from "./errors";

let client: PGlite;
let db: DbClient;

beforeEach(async () => {
  ({ client, db } = await createTestDb());
  await createTestUser(db, "alice");
  await createTestUser(db, "bob");

  await db.insert(savedItems).values([
    { id: "alice-item-1", userId: "alice", url: "https://example.test/a1", title: "A1", domain: "example.test" },
    { id: "alice-item-2", userId: "alice", url: "https://example.test/a2", title: "A2", domain: "example.test" },
    { id: "bob-item-1", userId: "bob", url: "https://example.test/b1", title: "B1", domain: "example.test" },
  ]);
  await db.insert(tags).values([
    { id: "alice-tag-1", userId: "alice", name: "a-tag-1" },
    { id: "bob-tag-1", userId: "bob", name: "b-tag-1" },
  ]);
  await db.insert(collections).values([
    { id: "alice-col-1", userId: "alice", name: "A Col 1" },
    { id: "bob-col-1", userId: "bob", name: "B Col 1" },
  ]);
});

afterEach(async () => {
  await client.close();
});

describe("assertOwnedItemIds", () => {
  it("returns an empty list for no ids (no query needed)", async () => {
    await expect(assertOwnedItemIds(db, "alice", [])).resolves.toEqual([]);
  });

  it("returns unique owned ids, deduplicating input", async () => {
    await expect(
      assertOwnedItemIds(db, "alice", ["alice-item-1", "alice-item-2", "alice-item-1"])
    ).resolves.toEqual(["alice-item-1", "alice-item-2"]);
  });

  it("rejects another tenant's item", async () => {
    await expect(assertOwnedItemIds(db, "alice", ["bob-item-1"])).rejects.toThrow(ValidationError);
    await expect(assertOwnedItemIds(db, "alice", ["bob-item-1"])).rejects.toThrow(
      "One or more items were not found"
    );
  });

  it("rejects a mixed list containing any foreign or unknown id", async () => {
    await expect(
      assertOwnedItemIds(db, "alice", ["alice-item-1", "bob-item-1"])
    ).rejects.toThrow("One or more items were not found");
    await expect(
      assertOwnedItemIds(db, "alice", ["alice-item-1", "missing-item"])
    ).rejects.toThrow("One or more items were not found");
  });
});

describe("assertOwnedTagIds", () => {
  it("returns empty, dedupes and accepts owned ids", async () => {
    await expect(assertOwnedTagIds(db, "alice", [])).resolves.toEqual([]);
    await expect(
      assertOwnedTagIds(db, "alice", ["alice-tag-1", "alice-tag-1"])
    ).resolves.toEqual(["alice-tag-1"]);
  });

  it("rejects foreign or unknown tags", async () => {
    await expect(assertOwnedTagIds(db, "alice", ["bob-tag-1"])).rejects.toThrow(
      "One or more tags were not found"
    );
    await expect(assertOwnedTagIds(db, "alice", ["alice-tag-1", "ghost"])).rejects.toThrow(
      ValidationError
    );
  });
});

describe("assertOwnedCollectionIds", () => {
  it("returns empty, dedupes and accepts owned ids", async () => {
    await expect(assertOwnedCollectionIds(db, "alice", [])).resolves.toEqual([]);
    await expect(
      assertOwnedCollectionIds(db, "alice", ["alice-col-1", "alice-col-1"])
    ).resolves.toEqual(["alice-col-1"]);
  });

  it("rejects foreign or unknown collections", async () => {
    await expect(assertOwnedCollectionIds(db, "alice", ["bob-col-1"])).rejects.toThrow(
      "One or more collections were not found"
    );
    await expect(
      assertOwnedCollectionIds(db, "alice", ["alice-col-1", "ghost"])
    ).rejects.toThrow(ValidationError);
  });
});
