import { describe, expect, it } from "vitest";
import {
  MAX_DESCRIPTION_LENGTH,
  MAX_ITEM_IDS_PER_REQUEST,
  MAX_ITEM_LINKS_PER_REQUEST,
  MAX_TAGS_PER_REQUEST,
  MAX_TITLE_LENGTH,
  MAX_URL_LENGTH,
  NOTE_MAX_LENGTH,
  bulkSchema,
  createApiKeySchema,
  createCollectionSchema,
  createItemSchema,
  createTagSchema,
  extensionSaveSchema,
  listQuerySchema,
  loginSchema,
  metadataSchema,
  noteSchema,
  registerSchema,
  renameTagSchema,
  searchQuerySchema,
  updateCollectionSchema,
  updateItemSchema,
} from "./schemas";

const longString = (length: number) => "a".repeat(length);

describe("createItemSchema", () => {
  const base = { url: "https://example.com/article", title: "A title" };

  it("accepts a minimal valid payload and applies defaults", () => {
    const parsed = createItemSchema.parse(base);
    expect(parsed.url).toBe(base.url);
    expect(parsed.title).toBe(base.title);
    expect(parsed.durationIsEstimate).toBeUndefined();
  });

  it("accepts metadata fields including durationIsEstimate", () => {
    const parsed = createItemSchema.parse({
      ...base,
      description: "desc",
      type: "article",
      duration: 7,
      durationIsEstimate: true,
      stars: 10,
      language: "TypeScript",
      tagNames: ["react", "frontend"],
      note: "note",
    });
    expect(parsed.durationIsEstimate).toBe(true);
  });

  it("rejects oversized title, description, url, note and tag lists", () => {
    expect(createItemSchema.safeParse({ ...base, title: " " }).success).toBe(false);
    expect(
      createItemSchema.safeParse({ ...base, title: longString(MAX_TITLE_LENGTH + 1) }).success
    ).toBe(false);
    expect(
      createItemSchema.safeParse({
        ...base,
        description: longString(MAX_DESCRIPTION_LENGTH + 1),
      }).success
    ).toBe(false);
    expect(
      createItemSchema.safeParse({ ...base, url: `https://example.com/${longString(MAX_URL_LENGTH)}` })
        .success
    ).toBe(false);
    expect(
      createItemSchema.safeParse({ ...base, note: longString(NOTE_MAX_LENGTH + 1) }).success
    ).toBe(false);
    expect(
      createItemSchema.safeParse({
        ...base,
        tagNames: Array.from({ length: MAX_TAGS_PER_REQUEST + 1 }, (_, i) => `tag-${i}`),
      }).success
    ).toBe(false);
    expect(
      createItemSchema.safeParse({ ...base, tagNames: [longString(51)] }).success
    ).toBe(false);
    expect(
      createItemSchema.safeParse({
        ...base,
        tagIds: Array.from({ length: MAX_ITEM_LINKS_PER_REQUEST + 1 }, (_, i) => `tag-${i}`),
      }).success
    ).toBe(false);
    expect(
      createItemSchema.safeParse({
        ...base,
        collectionIds: Array.from({ length: MAX_ITEM_LINKS_PER_REQUEST + 1 }, (_, i) => `col-${i}`),
      }).success
    ).toBe(false);
  });

  it("rejects invalid numeric metadata values", () => {
    for (const duration of [-1, 1.5, 100_001, "5"]) {
      expect(createItemSchema.safeParse({ ...base, duration }).success).toBe(false);
    }
    for (const stars of [-1, 1.5, 10_000_001]) {
      expect(createItemSchema.safeParse({ ...base, stars }).success).toBe(false);
    }
    expect(createItemSchema.safeParse({ ...base, duration: null, stars: null }).success).toBe(true);
  });

  it("rejects invalid urls and enum values", () => {
    expect(createItemSchema.safeParse({ ...base, url: "not a url" }).success).toBe(false);
    expect(createItemSchema.safeParse({ ...base, type: "podcast" }).success).toBe(false);
    expect(createItemSchema.safeParse({ ...base, status: "DONE" }).success).toBe(false);
    expect(createItemSchema.safeParse({ ...base, isFavorite: "yes" }).success).toBe(false);
  });
});

describe("updateItemSchema", () => {
  it("accepts valid partial updates and rejects invalid lengths/numbers", () => {
    expect(updateItemSchema.safeParse({ title: "New", progress: 100, duration: null }).success).toBe(
      true
    );
    expect(updateItemSchema.safeParse({ title: "" }).success).toBe(false);
    expect(updateItemSchema.safeParse({ title: longString(MAX_TITLE_LENGTH + 1) }).success).toBe(
      false
    );
    expect(
      updateItemSchema.safeParse({ description: longString(MAX_DESCRIPTION_LENGTH + 1) }).success
    ).toBe(false);
    for (const progress of [-1, 101, 50.5, "50"]) {
      expect(updateItemSchema.safeParse({ progress }).success).toBe(false);
    }
    expect(updateItemSchema.safeParse({ duration: -1 }).success).toBe(false);
    expect(updateItemSchema.safeParse({ stars: 10_000_001 }).success).toBe(false);
    expect(updateItemSchema.safeParse({ language: longString(51) }).success).toBe(false);
    expect(
      updateItemSchema.safeParse({
        tagIds: Array.from({ length: MAX_ITEM_LINKS_PER_REQUEST + 1 }, (_, i) => `tag-${i}`),
      }).success
    ).toBe(false);
  });
});

describe("bulkSchema", () => {
  it("caps itemIds at 100 and requires at least one", () => {
    expect(bulkSchema.safeParse({ action: "archive", itemIds: ["a"] }).success).toBe(true);
    expect(bulkSchema.safeParse({ action: "archive", itemIds: [] }).success).toBe(false);
    expect(
      bulkSchema.safeParse({
        action: "delete",
        itemIds: Array.from({ length: MAX_ITEM_IDS_PER_REQUEST + 1 }, (_, i) => `id-${i}`),
      }).success
    ).toBe(false);
    expect(
      bulkSchema.safeParse({
        action: "delete",
        itemIds: Array.from({ length: MAX_ITEM_IDS_PER_REQUEST }, (_, i) => `id-${i}`),
      }).success
    ).toBe(true);
  });

  it("validates action/status/tagId bounds", () => {
    expect(bulkSchema.safeParse({ action: "nope", itemIds: ["a"] }).success).toBe(false);
    expect(
      bulkSchema.safeParse({ action: "status", itemIds: ["a"], status: "BOGUS" }).success
    ).toBe(false);
    expect(
      bulkSchema.safeParse({ action: "addTag", itemIds: ["a"], tagId: longString(101) }).success
    ).toBe(false);
  });
});

describe("listQuerySchema and searchQuerySchema numeric validation", () => {
  it("coerces valid numeric query params", () => {
    const parsed = listQuerySchema.parse({ limit: "25", offset: "0" });
    expect(parsed.limit).toBe(25);
    expect(parsed.offset).toBe(0);
    expect(parsed.sortBy).toBe("savedAt");
    expect(parsed.sortOrder).toBe("desc");
  });

  it("treats empty numeric values as unset", () => {
    const parsed = listQuerySchema.parse({ limit: "", offset: "" });
    expect(parsed.limit).toBeUndefined();
    expect(parsed.offset).toBeUndefined();
  });

  it.each(["abc", "1.5", "NaN", "Infinity", "-Infinity", "10px"])(
    "rejects malformed limit %s",
    (limit) => {
      expect(listQuerySchema.safeParse({ limit }).success).toBe(false);
      expect(searchQuerySchema.safeParse({ limit }).success).toBe(false);
    }
  );

  it("rejects negative, fractional or malformed offset but allows 0 and large values", () => {
    for (const offset of ["-1", "1.5", "abc", "Infinity"]) {
      expect(listQuerySchema.safeParse({ offset }).success).toBe(false);
    }
    expect(listQuerySchema.parse({ offset: "0" }).offset).toBe(0);
    expect(listQuerySchema.parse({ offset: "100000" }).offset).toBe(100_000);
  });

  it("validates enums and string bounds on list/search queries", () => {
    expect(listQuerySchema.safeParse({ status: "NOPE" }).success).toBe(false);
    expect(listQuerySchema.safeParse({ favorite: "yes" }).success).toBe(false);
    expect(listQuerySchema.safeParse({ limit: "10", offset: "0", bogus: "x" }).success).toBe(true);
    expect(searchQuerySchema.safeParse({ q: longString(201) }).success).toBe(false);
    expect(searchQuerySchema.safeParse({ q: "ok", limit: "500" }).success).toBe(true);
  });
});

describe("note, tag and collection schemas", () => {
  it("notes require trimmed content within bounds", () => {
    expect(noteSchema.safeParse({ content: "  hello  " }).success).toBe(true);
    expect(noteSchema.safeParse({ content: "   " }).success).toBe(false);
    expect(noteSchema.safeParse({ content: longString(NOTE_MAX_LENGTH + 1) }).success).toBe(false);
    expect(noteSchema.safeParse({ content: longString(NOTE_MAX_LENGTH) }).success).toBe(true);
  });

  it("tags require valid names and hex colors", () => {
    expect(createTagSchema.safeParse({ name: "  react  ", color: "#a1B2c3" }).success).toBe(true);
    expect(createTagSchema.safeParse({ name: "" }).success).toBe(false);
    expect(createTagSchema.safeParse({ name: longString(51) }).success).toBe(false);
    expect(createTagSchema.safeParse({ name: "react", color: "red" }).success).toBe(false);
    expect(createTagSchema.safeParse({ name: "react", color: "#12345" }).success).toBe(false);
    expect(renameTagSchema.safeParse({ name: longString(51) }).success).toBe(false);
  });

  it("collections bound name, description, icon and color", () => {
    expect(
      createCollectionSchema.safeParse({
        name: "Backend",
        description: "Systems",
        icon: "server",
        color: "#6366f1",
      }).success
    ).toBe(true);
    expect(createCollectionSchema.safeParse({ name: "" }).success).toBe(false);
    expect(createCollectionSchema.safeParse({ name: longString(101) }).success).toBe(false);
    expect(createCollectionSchema.safeParse({ name: "x", description: longString(501) }).success).toBe(
      false
    );
    expect(createCollectionSchema.safeParse({ name: "x", icon: longString(51) }).success).toBe(false);
    expect(createCollectionSchema.safeParse({ name: "x", color: "#zzzzzz" }).success).toBe(false);
    expect(updateCollectionSchema.safeParse({ name: longString(101) }).success).toBe(false);
  });
});

describe("auth, api key, metadata and extension schemas", () => {
  it("api keys bound name and allowed expiry values", () => {
    expect(createApiKeySchema.safeParse({ name: "My key", expiresInDays: 90 }).success).toBe(true);
    expect(createApiKeySchema.safeParse({ name: "My key", expiresInDays: null }).success).toBe(true);
    expect(createApiKeySchema.safeParse({ name: "My key" }).success).toBe(true);
    expect(createApiKeySchema.safeParse({ name: "" }).success).toBe(false);
    expect(createApiKeySchema.safeParse({ name: longString(61) }).success).toBe(false);
    expect(createApiKeySchema.safeParse({ name: "k", expiresInDays: 45 }).success).toBe(false);
    expect(createApiKeySchema.safeParse({ name: "k", expiresInDays: 0 }).success).toBe(false);
  });

  it("registration and login bound password/email/name lengths", () => {
    expect(
      registerSchema.safeParse({
        name: "Ada Lovelace",
        email: "ada@example.com",
        password: "0123456789",
      }).success
    ).toBe(true);
    expect(
      registerSchema.safeParse({
        name: "A",
        email: "ada@example.com",
        password: "0123456789",
      }).success
    ).toBe(false);
    expect(
      registerSchema.safeParse({
        name: "Ada Lovelace",
        email: "ada@example.com",
        password: longString(73),
      }).success
    ).toBe(false);
    expect(
      registerSchema.safeParse({
        name: "Ada Lovelace",
        email: `${longString(250)}@example.com`,
        password: "0123456789",
      }).success
    ).toBe(false);
    expect(loginSchema.safeParse({ email: "ada@example.com", password: "x" }).success).toBe(true);
    expect(
      loginSchema.safeParse({ email: "ada@example.com", password: longString(73) }).success
    ).toBe(false);
    expect(loginSchema.safeParse({ email: "not-an-email", password: "x" }).success).toBe(false);
  });

  it("metadata and extension save schemas bound urls, notes and tag lists", () => {
    expect(metadataSchema.safeParse({ url: "https://example.com/" }).success).toBe(true);
    expect(metadataSchema.safeParse({ url: "" }).success).toBe(false);
    expect(
      metadataSchema.safeParse({ url: `https://example.com/${longString(MAX_URL_LENGTH)}` }).success
    ).toBe(false);
    expect(
      extensionSaveSchema.safeParse({
        url: "https://example.com/",
        note: "hello",
        tagNames: ["one", "two"],
      }).success
    ).toBe(true);
    expect(extensionSaveSchema.safeParse({ url: "not a url" }).success).toBe(false);
    expect(
      extensionSaveSchema.safeParse({ url: "https://example.com/", note: longString(NOTE_MAX_LENGTH + 1) })
        .success
    ).toBe(false);
    expect(
      extensionSaveSchema.safeParse({
        url: "https://example.com/",
        tagNames: Array.from({ length: MAX_TAGS_PER_REQUEST + 1 }, (_, i) => `t${i}`),
      }).success
    ).toBe(false);
  });
});
