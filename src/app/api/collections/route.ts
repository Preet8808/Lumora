import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { getUserCollections, createCollection } from "@/lib/services/collections.service";
import { handleServiceError, serverError } from "@/lib/api/http";
import { z } from "zod";

const hexColorSchema = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/, "Color must be a hex value like #3b82f6");

const createCollectionSchema = z.object({
  name: z.string().trim().min(1, "Collection name is required").max(100, "Collection name is too long"),
  description: z.string().max(500, "Description is too long").optional(),
  color: hexColorSchema.optional(),
  icon: z.string().max(50).optional(),
});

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
