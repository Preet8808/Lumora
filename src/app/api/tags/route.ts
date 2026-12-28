import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { getUserTags, createTag } from "@/lib/services/tags.service";
import { handleServiceError, serverError } from "@/lib/api/http";
import { createTagSchema } from "@/lib/validation/schemas";

export async function GET() {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const tags = await getUserTags(session.id);
    return NextResponse.json({ tags });
  } catch (error) {
    return serverError("GET tags error", error);
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    const parsed = createTagSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
    }

    const { tag, created } = await createTag(session.id, parsed.data.name, parsed.data.color);
    return NextResponse.json(
      { success: true, created, tag },
      { status: created ? 201 : 200 }
    );
  } catch (error) {
    return handleServiceError("POST tag error", error);
  }
}
