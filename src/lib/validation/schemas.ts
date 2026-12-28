import { z } from "zod";
import { ITEM_STATUSES, ITEM_TYPES } from "@/lib/db/schema";

/**
 * Shared Zod request schemas for every API route. Keeping them in one pure
 * module makes the input contracts centrally reviewable and unit-testable.
 */

export const NOTE_MAX_LENGTH = 10_000;
export const MAX_TAGS_PER_REQUEST = 20;
export const MAX_ITEM_IDS_PER_REQUEST = 100;
export const MAX_ITEM_LINKS_PER_REQUEST = 50;
export const MAX_TITLE_LENGTH = 300;
export const MAX_DESCRIPTION_LENGTH = 2_000;
export const MAX_URL_LENGTH = 2_048;

export const hexColorSchema = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/, "Color must be a hex value like #6366f1");

const emptyStringToUndefined = (value: unknown) =>
  typeof value === "string" && value.trim() === "" ? undefined : value;

/** Coerces numeric query-string values; empty, fractional or non-numeric input is handled strictly. */
const optionalIntQuery = z.preprocess(
  emptyStringToUndefined,
  z.coerce.number().int().finite().optional()
);

const optionalNonNegativeIntQuery = z.preprocess(
  emptyStringToUndefined,
  z.coerce.number().int().min(0).finite().optional()
);

const idSchema = z.string().trim().min(1).max(100);
const tagNameSchema = z.string().trim().min(1).max(50);

// ---------------------------------------------------------------------------
// Items
// ---------------------------------------------------------------------------

export const createItemSchema = z.object({
  url: z.string().trim().max(MAX_URL_LENGTH).url("Valid URL required"),
  title: z
    .string()
    .trim()
    .min(1, "Title required")
    .max(MAX_TITLE_LENGTH, "Title is too long"),
  description: z
    .string()
    .max(MAX_DESCRIPTION_LENGTH, "Description is too long")
    .optional(),
  // Accepted for backward compatibility but ignored: the server derives it from the URL.
  domain: z.string().max(255).optional(),
  type: z.enum(ITEM_TYPES).optional(),
  thumbnailUrl: z.string().max(MAX_URL_LENGTH).nullable().optional(),
  faviconUrl: z.string().max(MAX_URL_LENGTH).nullable().optional(),
  author: z.string().max(200).nullable().optional(),
  duration: z.number().int().min(0).max(100_000).nullable().optional(),
  durationIsEstimate: z.boolean().optional(),
  stars: z.number().int().min(0).max(10_000_000).nullable().optional(),
  language: z.string().max(50).nullable().optional(),
  status: z.enum(ITEM_STATUSES).optional(),
  isFavorite: z.boolean().optional(),
  tagIds: z.array(idSchema).max(MAX_ITEM_LINKS_PER_REQUEST).optional(),
  tagNames: z.array(tagNameSchema).max(MAX_TAGS_PER_REQUEST).optional(),
  collectionIds: z.array(idSchema).max(MAX_ITEM_LINKS_PER_REQUEST).optional(),
  note: z.string().max(NOTE_MAX_LENGTH, "Note is too long").optional(),
});

export const updateItemSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, "Title cannot be empty")
    .max(MAX_TITLE_LENGTH, "Title is too long")
    .optional(),
  description: z
    .string()
    .max(MAX_DESCRIPTION_LENGTH, "Description is too long")
    .optional(),
  status: z.enum(ITEM_STATUSES).optional(),
  isFavorite: z.boolean().optional(),
  progress: z
    .number()
    .int("Progress must be a whole number")
    .min(0, "Progress must be between 0 and 100")
    .max(100, "Progress must be between 0 and 100")
    .optional(),
  duration: z.number().int().min(0).max(100_000).nullable().optional(),
  stars: z.number().int().min(0).max(10_000_000).nullable().optional(),
  language: z.string().max(50).nullable().optional(),
  tagIds: z.array(idSchema).max(MAX_ITEM_LINKS_PER_REQUEST).optional(),
  collectionIds: z.array(idSchema).max(MAX_ITEM_LINKS_PER_REQUEST).optional(),
});

export const listQuerySchema = z.object({
  status: z.enum(ITEM_STATUSES).optional(),
  favorite: z.enum(["true", "false"]).optional(),
  type: z.enum(ITEM_TYPES).optional(),
  tagId: z.string().max(100).optional(),
  collectionId: z.string().max(100).optional(),
  domain: z.string().max(255).optional(),
  sortBy: z.enum(["savedAt", "title", "progress"]).default("savedAt"),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
  // Page size is clamped to 1–100 by the service; negative/fractional offsets are rejected.
  limit: optionalIntQuery,
  offset: optionalNonNegativeIntQuery,
  inProgress: z.enum(["true", "false"]).optional(),
});

export const bulkSchema = z.object({
  action: z.enum(["archive", "status", "delete", "addTag"]),
  itemIds: z
    .array(idSchema)
    .min(1, "At least one item required")
    .max(MAX_ITEM_IDS_PER_REQUEST, "Too many items (maximum 100 per request)"),
  status: z.enum(ITEM_STATUSES).optional(),
  tagId: z.string().trim().min(1).max(100).optional(),
});

export const noteSchema = z.object({
  content: z
    .string()
    .trim()
    .min(1, "Content cannot be empty")
    .max(NOTE_MAX_LENGTH, "Note is too long"),
});

export const searchQuerySchema = z.object({
  q: z.string().max(200).optional(),
  type: z.enum(ITEM_TYPES).optional(),
  status: z.enum(ITEM_STATUSES).optional(),
  tagId: z.string().max(100).optional(),
  collectionId: z.string().max(100).optional(),
  domain: z.string().max(255).optional(),
  favorite: z.enum(["true", "false"]).optional(),
  // Clamped to 1–100 (default 50) by the search service.
  limit: optionalIntQuery,
});

// ---------------------------------------------------------------------------
// Metadata
// ---------------------------------------------------------------------------

export const metadataSchema = z.object({
  url: z.string().trim().min(1, "URL is required").max(MAX_URL_LENGTH, "URL is too long"),
});

// ---------------------------------------------------------------------------
// Tags & collections
// ---------------------------------------------------------------------------

export const createTagSchema = z.object({
  name: tagNameSchema,
  color: hexColorSchema.optional(),
});

export const renameTagSchema = z.object({
  name: z.string().trim().min(1, "Name required").max(50, "Tag name is too long"),
});

export const createCollectionSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Collection name is required")
    .max(100, "Collection name is too long"),
  description: z.string().max(500, "Description is too long").optional(),
  color: hexColorSchema.optional(),
  icon: z.string().max(50).optional(),
});

export const updateCollectionSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Collection name is required")
    .max(100, "Collection name is too long")
    .optional(),
  description: z.string().max(500, "Description is too long").optional(),
  color: hexColorSchema.optional(),
  icon: z.string().max(50).optional(),
});

// ---------------------------------------------------------------------------
// API keys, auth & extension
// ---------------------------------------------------------------------------

export const createApiKeySchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Name is required")
    .max(60, "Name must be at most 60 characters"),
  expiresInDays: z.union([z.literal(30), z.literal(90), z.literal(365)]).nullable().optional(),
});

export const registerSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Name must be at least 2 characters")
    .max(80, "Name must be at most 80 characters"),
  email: z.string().trim().max(254).email("Invalid email address"),
  password: z
    .string()
    .min(10, "Password must be at least 10 characters")
    .max(72, "Password must be at most 72 characters"),
});

export const loginSchema = z.object({
  email: z.string().trim().max(254).email(),
  password: z.string().min(1).max(72),
});

export const extensionSaveSchema = z.object({
  url: z.string().trim().max(MAX_URL_LENGTH).url("A valid URL is required"),
  note: z.string().max(NOTE_MAX_LENGTH).optional(),
  tagNames: z.array(tagNameSchema).max(MAX_TAGS_PER_REQUEST).optional(),
});
