import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { bulkUpdateStatus, bulkDelete, bulkAddTag } from "@/lib/services/items.service";
import { handleServiceError } from "@/lib/api/http";
import { ITEM_STATUSES } from "@/lib/db/schema";
import { z } from "zod";

const bulkSchema = z.object({
  action: z.enum(["archive", "status", "delete", "addTag"]),
  itemIds: z
    .array(z.string().min(1).max(100))
    .min(1, "At least one item required")
    .max(100, "Too many items (maximum 100 per request)"),
  status: z.enum(ITEM_STATUSES).optional(),
  tagId: z.string().min(1).max(100).optional(),
});

export async function POST(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    const parsed = bulkSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
    }

    const { action, itemIds, status, tagId } = parsed.data;

    if (action === "status" && !status) {
      return NextResponse.json({ error: "Status is required for this action" }, { status: 400 });
    }
    if (action === "addTag" && !tagId) {
      return NextResponse.json({ error: "tagId is required for this action" }, { status: 400 });
    }

    let affectedCount = 0;

    if (action === "archive") {
      affectedCount = await bulkUpdateStatus(itemIds, session.id, "ARCHIVED");
    } else if (action === "status" && status) {
      affectedCount = await bulkUpdateStatus(itemIds, session.id, status);
    } else if (action === "delete") {
      affectedCount = await bulkDelete(itemIds, session.id);
    } else if (action === "addTag" && tagId) {
      affectedCount = await bulkAddTag(itemIds, session.id, tagId);
    }

    // Delete/status actions that matched nothing get an honest 404. addTag is
    // idempotent, so 0 newly linked items is still a successful result.
    if (affectedCount === 0 && (action === "delete" || action === "status" || action === "archive")) {
      return NextResponse.json({ error: "No matching items found" }, { status: 404 });
    }

    return NextResponse.json({ success: true, affectedCount });
  } catch (error) {
    return handleServiceError("Bulk action error", error);
  }
}
