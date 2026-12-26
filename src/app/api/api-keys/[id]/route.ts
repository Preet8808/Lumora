import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { revokeApiKey } from "@/lib/services/api-keys.service";
import { serverError } from "@/lib/api/http";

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
    const revoked = await revokeApiKey(id, session.id);
    if (!revoked) {
      return NextResponse.json({ error: "API key not found" }, { status: 404 });
    }

    return NextResponse.json({ success: true, message: "API key revoked" });
  } catch (error) {
    return serverError("DELETE api-key error", error);
  }
}
