import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { extractMetadata } from "@/lib/metadata/extractor";
import { isSafeUrl } from "@/lib/metadata/ssrf";
import { rateLimited } from "@/lib/api/http";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { z } from "zod";

const metadataSchema = z.object({
  url: z.string().trim().min(1, "URL is required").max(2048, "URL is too long"),
});

const MAX_METADATA_FETCHES_PER_MINUTE = 30;

export async function POST(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const limit = consumeRateLimit(
      `metadata:${session.id}`,
      MAX_METADATA_FETCHES_PER_MINUTE,
      60_000
    );
    if (!limit.allowed) {
      return rateLimited(limit.retryAfterSeconds);
    }

    const body = await req.json();
    const parsed = metadataSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid URL input" }, { status: 400 });
    }

    const safeCheck = await isSafeUrl(parsed.data.url);
    if (!safeCheck.safe) {
      return NextResponse.json(
        {
          error: safeCheck.reason || "URL violates security policy (private or loopback IP)",
          blocked: true,
        },
        { status: 400 }
      );
    }

    const metadata = await extractMetadata(parsed.data.url);
    return NextResponse.json({ success: true, metadata });
  } catch (error) {
    // Do not leak internal error details; clients use the manual-entry fallback.
    console.error("Metadata extraction error:", error);
    return NextResponse.json(
      {
        error: "Metadata could not be fetched automatically. You can enter details manually.",
        fallback: true,
      },
      { status: 200 }
    );
  }
}
