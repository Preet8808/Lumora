import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { createItem, getItems, getStats } from "@/lib/services/items.service";
import { isSafeUrl, toHttpUrl } from "@/lib/metadata/ssrf";
import { rateLimited, serverError } from "@/lib/api/http";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { z } from "zod";

const createItemSchema = z.object({
  url: z.string().trim().max(2048).url("Valid URL required"),
  title: z.string().trim().min(1, "Title required").max(300, "Title is too long"),
  description: z.string().max(2000, "Description is too long").optional(),
  // Accepted for backward compatibility but ignored: the server derives it from the URL.
  domain: z.string().max(255).optional(),
  type: z.string().max(30).optional(),
  thumbnailUrl: z.string().max(2048).nullable().optional(),
  faviconUrl: z.string().max(2048).nullable().optional(),
  author: z.string().max(200).nullable().optional(),
  duration: z.number().int().min(0).max(100_000).nullable().optional(),
  status: z.enum(["INBOX", "WANT_TO_READ", "IN_PROGRESS", "FINISHED", "ARCHIVED"]).optional(),
  isFavorite: z.boolean().optional(),
  tagIds: z.array(z.string().max(100)).max(50).optional(),
  tagNames: z.array(z.string().trim().max(50)).max(20).optional(),
  collectionIds: z.array(z.string().max(100)).max(50).optional(),
  note: z.string().max(10_000, "Note is too long").optional(),
});

const MAX_CREATES_PER_MINUTE = 60;

export async function GET(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const status = searchParams.get("status") || undefined;
    const isFavoriteParam = searchParams.get("favorite");
    const isFavorite = isFavoriteParam !== null ? isFavoriteParam === "true" : undefined;
    const type = searchParams.get("type") || undefined;
    const tagId = searchParams.get("tagId") || undefined;
    const collectionId = searchParams.get("collectionId") || undefined;
    const domain = searchParams.get("domain") || undefined;
    const sortByParam = searchParams.get("sortBy");
    const sortBy = sortByParam === "title" || sortByParam === "progress" ? sortByParam : "savedAt";
    const sortOrder = searchParams.get("sortOrder") === "asc" ? "asc" : "desc";
    const limit = searchParams.get("limit") ? parseInt(searchParams.get("limit")!, 10) : undefined;
    const offset = searchParams.get("offset") ? parseInt(searchParams.get("offset")!, 10) : undefined;

    const items = await getItems({
      userId: session.id,
      status,
      isFavorite,
      type,
      tagId,
      collectionId,
      domain,
      sortBy,
      sortOrder,
      limit,
      offset,
    });

    const stats = await getStats(session.id);

    return NextResponse.json({ items, stats });
  } catch (error) {
    return serverError("GET items error", error);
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

    const item = await createItem({
      ...itemInput,
      url: normalizedUrl,
      domain: derivedDomain,
      thumbnailUrl: toHttpUrl(itemInput.thumbnailUrl),
      faviconUrl: toHttpUrl(itemInput.faviconUrl),
      userId: session.id,
    });

    return NextResponse.json({ success: true, item }, { status: 201 });
  } catch (error) {
    return serverError("POST items error", error);
  }
}
