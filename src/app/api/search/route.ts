import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { searchItems } from "@/lib/services/search.service";
import { serverError } from "@/lib/api/http";
import { ITEM_STATUSES, ITEM_TYPES } from "@/lib/db/schema";
import { z } from "zod";

const searchQuerySchema = z.object({
  q: z.string().max(200).optional(),
  type: z.enum(ITEM_TYPES).optional(),
  status: z.enum(ITEM_STATUSES).optional(),
  tagId: z.string().max(100).optional(),
  collectionId: z.string().max(100).optional(),
  domain: z.string().max(255).optional(),
  favorite: z.enum(["true", "false"]).optional(),
  // Clamped to 1–100 (default 50) by the search service.
  limit: z.coerce.number().int().finite().optional(),
});

export async function GET(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(req.url);
    const raw = Object.fromEntries(searchParams);
    const cleaned = Object.fromEntries(
      Object.entries(raw).filter(([, value]) => value !== "")
    );

    const parsed = searchQuerySchema.safeParse(cleaned);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
    }

    const query = parsed.data;
    const results = await searchItems(session.id, {
      query: query.q,
      type: query.type,
      status: query.status,
      tagId: query.tagId,
      collectionId: query.collectionId,
      domain: query.domain,
      isFavorite:
        query.favorite !== undefined ? query.favorite === "true" : undefined,
      limit: query.limit,
    });

    return NextResponse.json({ results });
  } catch (error) {
    return serverError("Search API error", error);
  }
}
