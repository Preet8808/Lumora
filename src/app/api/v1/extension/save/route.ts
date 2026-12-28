import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { extractMetadata } from "@/lib/metadata/extractor";
import { isSafeUrl } from "@/lib/metadata/ssrf";
import { authenticateApiKey } from "@/lib/services/api-keys.service";
import { createItem, getItemByUrl } from "@/lib/services/items.service";
import { ServiceError } from "@/lib/services/errors";
import { consumeRateLimit, getClientIp } from "@/lib/security/rate-limit";
import { extensionSaveSchema } from "@/lib/validation/schemas";

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type",
  "Access-Control-Max-Age": "86400",
};

function jsonWithCors(
  data: unknown,
  status = 200,
  extraHeaders: Record<string, string> = {}
): NextResponse {
  return NextResponse.json(data, { status, headers: { ...CORS_HEADERS, ...extraHeaders } });
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS });
}

export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req.headers);
    const authLimit = consumeRateLimit(`ext-auth:${ip}`, 60, 60_000);
    if (!authLimit.allowed) {
      return jsonWithCors(
        { error: "Too many requests. Please try again later." },
        429,
        { "Retry-After": String(authLimit.retryAfterSeconds) }
      );
    }

    let userId: string | null = null;

    // 1. If an Authorization header is present it is the ONLY accepted auth
    //    method. An invalid bearer token must never silently fall back to the
    //    browser session cookie.
    const authHeader = req.headers.get("authorization");
    if (authHeader !== null) {
      const match = /^Bearer\s+(\S+)$/i.exec(authHeader.trim());
      if (!match) {
        return jsonWithCors(
          { error: "Unauthorized: expected `Authorization: Bearer <api-key>`" },
          401
        );
      }

      const auth = await authenticateApiKey(match[1]);
      if (!auth) {
        return jsonWithCors({ error: "Unauthorized: invalid or expired API key" }, 401);
      }
      userId = auth.userId;
    } else {
      // 2. No Authorization header: allow same-origin browser session cookie.
      const session = await getSession();
      if (session) {
        userId = session.id;
      }
    }

    if (!userId) {
      return jsonWithCors(
        {
          error:
            "Unauthorized: provide an API key via `Authorization: Bearer <key>` or sign in to your browser session",
        },
        401
      );
    }

    const userLimit = consumeRateLimit(`ext-save:${userId}`, 30, 60_000);
    if (!userLimit.allowed) {
      return jsonWithCors(
        { error: "Too many requests. Please try again later." },
        429,
        { "Retry-After": String(userLimit.retryAfterSeconds) }
      );
    }

    const body = await req.json();
    const parsed = extensionSaveSchema.safeParse(body);
    if (!parsed.success) {
      return jsonWithCors({ error: parsed.error.issues[0].message }, 400);
    }

    const { url, note, tagNames } = parsed.data;

    // Validate URL against SSRF policy before doing any work.
    const safeCheck = await isSafeUrl(url);
    if (!safeCheck.safe || !safeCheck.url) {
      return jsonWithCors(
        { error: safeCheck.reason || "Target URL violates security policy" },
        400
      );
    }

    const normalizedUrl = safeCheck.url.toString();

    // Saving the same URL twice returns the existing item untouched. Answer
    // duplicates before any remote metadata lookup so repeated saves are fast
    // and never depend on third-party APIs.
    const existing = await getItemByUrl(userId, normalizedUrl);
    if (existing) {
      return jsonWithCors(
        {
          success: true,
          duplicate: true,
          message: "Already saved in Lumora",
          item: existing,
        },
        200
      );
    }

    // Extract rich metadata automatically
    const metadata = await extractMetadata(normalizedUrl);

    // Save directly to user's Inbox. createItem enforces the same duplicate
    // policy transactionally in case of concurrent requests.
    const { item, duplicate } = await createItem({
      userId,
      url: metadata.url,
      title: metadata.title,
      description: metadata.description,
      domain: metadata.domain,
      type: metadata.type,
      thumbnailUrl: metadata.thumbnailUrl,
      faviconUrl: metadata.faviconUrl,
      author: metadata.author,
      duration: metadata.duration,
      durationIsEstimate: metadata.durationIsEstimate,
      stars: metadata.stars,
      language: metadata.language,
      status: "INBOX",
      isFavorite: false,
      tagNames: tagNames || [],
      note,
    });

    return jsonWithCors(
      {
        success: true,
        duplicate,
        message: duplicate ? "Already saved in Lumora" : "Saved to Lumora inbox",
        item,
      },
      duplicate ? 200 : 201
    );
  } catch (error) {
    if (error instanceof ServiceError) {
      return jsonWithCors({ error: error.message }, error.status);
    }
    console.error("Extension save error:", error);
    return jsonWithCors({ error: "Failed to process save" }, 500);
  }
}
