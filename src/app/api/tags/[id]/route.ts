import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { renameTag, deleteTag } from "@/lib/services/tags.service";
import { handleServiceError } from "@/lib/api/http";
import { z } from "zod";

const renameSchema = z.object({
  name: z.string().trim().min(1, "Name required").max(50, "Tag name is too long"),
});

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
    const parsed = renameSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
    }

    const updated = await renameTag(id, session.id, parsed.data.name);
    if (!updated) {
      return NextResponse.json({ error: "Tag not found or unauthorized" }, { status: 404 });
    }

    return NextResponse.json({ success: true, tag: updated });
  } catch (error) {
    return handleServiceError("PATCH tag error", error);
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
    const deleted = await deleteTag(id, session.id);
    if (!deleted) {
      return NextResponse.json({ error: "Tag not found" }, { status: 404 });
    }

    return NextResponse.json({ success: true, message: "Tag deleted" });
  } catch (error) {
    return handleServiceError("DELETE tag error", error);
  }
}
