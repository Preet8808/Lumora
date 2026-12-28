import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { createApiKey, listApiKeys } from "@/lib/services/api-keys.service";
import { rateLimited, serverError } from "@/lib/api/http";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { createApiKeySchema } from "@/lib/validation/schemas";

const MAX_KEYS_PER_USER = 20;
const MAX_CREATES_PER_HOUR = 20;

const NO_STORE = { "Cache-Control": "no-store" };

export async function GET() {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const apiKeys = await listApiKeys(session.id);
    return NextResponse.json({ apiKeys }, { headers: NO_STORE });
  } catch (error) {
    return serverError("GET api-keys error", error);
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const limit = consumeRateLimit(
      `api-key-create:${session.id}`,
      MAX_CREATES_PER_HOUR,
      60 * 60 * 1000
    );
    if (!limit.allowed) {
      return rateLimited(limit.retryAfterSeconds);
    }

    const body = await req.json();
    const parsed = createApiKeySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 });
    }

    const existing = await listApiKeys(session.id);
    if (existing.length >= MAX_KEYS_PER_USER) {
      return NextResponse.json(
        { error: `You can have at most ${MAX_KEYS_PER_USER} API keys. Revoke one first.` },
        { status: 400 }
      );
    }

    const { token, apiKey } = await createApiKey(
      session.id,
      parsed.data.name,
      parsed.data.expiresInDays ?? null
    );

    return NextResponse.json({ success: true, token, apiKey }, { status: 201, headers: NO_STORE });
  } catch (error) {
    return serverError("POST api-key error", error);
  }
}
