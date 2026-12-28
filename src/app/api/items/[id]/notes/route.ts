import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { getItemNote, upsertItemNote, NOTE_MAX_LENGTH } from "@/lib/services/notes.service";
import { handleServiceError, serverError } from "@/lib/api/http";
import { z } from "zod";

const noteSchema = z.object({
  content: z
    .string()
    .trim()
    .min(1, "Content cannot be empty")
    .max(NOTE_MAX_LENGTH, "Note is too long"),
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
    const note = await getItemNote(id, session.id);
    return NextResponse.json({ note });
  } catch (error) {
    return serverError("GET note error", error);
  }
}

export async function POST(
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
    const parsed = noteSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
    }

    const note = await upsertItemNote(id, session.id, parsed.data.content);
    if (!note) {
      return NextResponse.json({ error: "Item not found" }, { status: 404 });
    }
    return NextResponse.json({ success: true, note });
  } catch (error) {
    return handleServiceError("POST note error", error);
  }
}
