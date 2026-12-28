import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { getItemById, updateItem, deleteItem } from "@/lib/services/items.service";
import { handleServiceError } from "@/lib/api/http";
import { ITEM_STATUSES } from "@/lib/db/schema";
import { z } from "zod";

const updateItemSchema = z.object({
  title: z.string().trim().min(1, "Title cannot be empty").max(300, "Title is too long").optional(),
  description: z.string().max(2000, "Description is too long").optional(),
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
  tagIds: z.array(z.string().max(100)).max(50).optional(),
  collectionIds: z.array(z.string().max(100)).max(50).optional(),
});

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await context.params;
    const item = await getItemById(id, session.id);
    if (!item) {
      return NextResponse.json({ error: "Item not found" }, { status: 404 });
    }

    return NextResponse.json({ item });
  } catch (error) {
    return handleServiceError("GET item error", error);
  }
}

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await context.params;
    const body = await req.json();
    const parsed = updateItemSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
    }

    const updated = await updateItem(id, session.id, parsed.data);
    if (!updated) {
      return NextResponse.json({ error: "Item not found or unauthorized" }, { status: 404 });
    }

    return NextResponse.json({ success: true, item: updated });
  } catch (error) {
    return handleServiceError("PATCH item error", error);
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await context.params;
    const deleted = await deleteItem(id, session.id);
    if (!deleted) {
      return NextResponse.json({ error: "Item not found" }, { status: 404 });
    }

    return NextResponse.json({ success: true, message: "Item deleted" });
  } catch (error) {
    return handleServiceError("DELETE item error", error);
  }
}
