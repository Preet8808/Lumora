import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { getUserCollections, createCollection } from "@/lib/services/collections.service";
import { handleServiceError, serverError } from "@/lib/api/http";
import { createCollectionSchema } from "@/lib/validation/schemas";

export async function GET() {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const collections = await getUserCollections(session.id);
    return NextResponse.json({ collections });
  } catch (error) {
    return serverError("GET collections error", error);
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await req.json();
    const parsed = createCollectionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
    }

    const collection = await createCollection(session.id, parsed.data);
    return NextResponse.json({ success: true, collection }, { status: 201 });
  } catch (error) {
    return handleServiceError("POST collection error", error);
  }
}
