import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import {
  getCollectionById,
  updateCollection,
  deleteCollection,
} from "@/lib/services/collections.service";
import { handleServiceError } from "@/lib/api/http";
import { z } from "zod";

const hexColorSchema = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/, "Color must be a hex value like #3b82f6");

const updateSchema = z.object({
  name: z.string().trim().min(1, "Collection name is required").max(100, "Collection name is too long").optional(),
  description: z.string().max(500, "Description is too long").optional(),
  color: hexColorSchema.optional(),
  icon: z.string().max(50).optional(),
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
    const collection = await getCollectionById(id, session.id);
    if (!collection) {
      return NextResponse.json({ error: "Collection not found" }, { status: 404 });
    }

    return NextResponse.json({ collection });
  } catch (error) {
    return handleServiceError("GET collection error", error);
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
    const parsed = updateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
    }

    const updated = await updateCollection(id, session.id, parsed.data);
    if (!updated) {
      return NextResponse.json({ error: "Collection not found or unauthorized" }, { status: 404 });
    }

    return NextResponse.json({ success: true, collection: updated });
  } catch (error) {
    return handleServiceError("PATCH collection error", error);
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
    const deleted = await deleteCollection(id, session.id);
    if (!deleted) {
      return NextResponse.json({ error: "Collection not found" }, { status: 404 });
    }

    return NextResponse.json({ success: true, message: "Collection deleted" });
  } catch (error) {
    return handleServiceError("DELETE collection error", error);
  }
}
