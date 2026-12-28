import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { createItem, getItems, getStats } from "@/lib/services/items.service";
import { isSafeUrl, toHttpUrl } from "@/lib/metadata/ssrf";
import { handleServiceError, rateLimited } from "@/lib/api/http";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { createItemSchema, listQuerySchema } from "@/lib/validation/schemas";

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
