import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { createItem, getItems, getStats } from "@/lib/services/items.service";
import { isSafeUrl, toHttpUrl } from "@/lib/metadata/ssrf";
import { handleServiceError, rateLimited } from "@/lib/api/http";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { ITEM_STATUSES, ITEM_TYPES } from "@/lib/db/schema";
import { z } from "zod";

const createItemSchema = z.object({
  url: z.string().trim().max(2048).url("Valid URL required"),
  title: z.string().trim().min(1, "Title required").max(300, "Title is too long"),
  description: z.string().max(2000, "Description is too long").optional(),
  // Accepted for backward compatibility but ignored: the server derives it from the URL.
  domain: z.string().max(255).optional(),
  type: z.enum(ITEM_TYPES).optional(),
  thumbnailUrl: z.string().max(2048).nullable().optional(),
  faviconUrl: z.string().max(2048).nullable().optional(),
  author: z.string().max(200).nullable().optional(),
  duration: z.number().int().min(0).max(100_000).nullable().optional(),
  stars: z.number().int().min(0).max(10_000_000).nullable().optional(),
  language: z.string().max(50).nullable().optional(),
  status: z.enum(ITEM_STATUSES).optional(),
  isFavorite: z.boolean().optional(),
  tagIds: z.array(z.string().max(100)).max(50).optional(),
  tagNames: z.array(z.string().trim().max(50)).max(20).optional(),
  collectionIds: z.array(z.string().max(100)).max(50).optional(),
  note: z.string().max(10_000, "Note is too long").optional(),
});

const listQuerySchema = z.object({
  status: z.enum(ITEM_STATUSES).optional(),
  favorite: z.enum(["true", "false"]).optional(),
  type: z.enum(ITEM_TYPES).optional(),
  tagId: z.string().max(100).optional(),
  collectionId: z.string().max(100).optional(),
  domain: z.string().max(255).optional(),
  sortBy: z.enum(["savedAt", "title", "progress"]).default("savedAt"),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
  // Page size is clamped to 1–100 by the service; negative offsets are rejected.
  limit: z.coerce.number().int().finite().optional(),
  offset: z.coerce.number().int().min(0).optional(),
  inProgress: z.enum(["true", "false"]).optional(),
});

const MAX_CREATES_PER_MINUTE = 60;

export async function GET(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const parsed = listQuerySchema.safeParse(Object.fromEntries(searchParams));
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
    }

    const query = parsed.data;
    const [page, stats] = await Promise.all([
      getItems({
        userId: session.id,
        status: query.status,
        isFavorite: query.favorite !== undefined ? query.favorite === "true" : undefined,
        type: query.type,
        tagId: query.tagId,
        collectionId: query.collectionId,
        domain: query.domain,
        inProgress: query.inProgress === "true" ? true : undefined,
        sortBy: query.sortBy,
        sortOrder: query.sortOrder,
        limit: query.limit,
        offset: query.offset,
      }),
      getStats(session.id),
    ]);

    return NextResponse.json({
      items: page.items,
      total: page.total,
      limit: page.limit,
      offset: page.offset,
      stats,
    });
  } catch (error) {
    return handleServiceError("GET items error", error);
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const limit = consumeRateLimit(
      `items-create:${session.id}`,
      MAX_CREATES_PER_MINUTE,
      60_000
    );
    if (!limit.allowed) {
      return rateLimited(limit.retryAfterSeconds);
    }

    const body = await req.json();
    const parsed = createItemSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
    }

    const itemInput = parsed.data;

    // Only http/https URLs are stored or rendered as links.
    const safeCheck = await isSafeUrl(itemInput.url);
    if (!safeCheck.safe || !safeCheck.url) {
      return NextResponse.json(
        { error: safeCheck.reason || "URL is not allowed" },
        { status: 400 }
      );
    }

    const normalizedUrl = safeCheck.url.toString();
    const derivedDomain = safeCheck.url.hostname.replace(/^www\./, "");

    const { item, duplicate } = await createItem({
      ...itemInput,
      url: normalizedUrl,
      domain: derivedDomain,
      thumbnailUrl: toHttpUrl(itemInput.thumbnailUrl),
      faviconUrl: toHttpUrl(itemInput.faviconUrl),
      userId: session.id,
    });

    return NextResponse.json(
      { success: true, duplicate, item },
      { status: duplicate ? 200 : 201 }
    );
  } catch (error) {
    return handleServiceError("POST items error", error);
  }
}
