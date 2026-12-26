import { NextResponse } from "next/server";
import { bumpTokenVersion, destroySession, getSession } from "@/lib/auth/session";
import { serverError } from "@/lib/api/http";

export async function POST() {
  try {
    const session = await getSession();
    if (session) {
      await bumpTokenVersion(session.id);
    }
    await destroySession();
    return NextResponse.json({ success: true, message: "Signed out of all sessions" });
  } catch (error) {
    return serverError("Logout-all error", error);
  }
}
