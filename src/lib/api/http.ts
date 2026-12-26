import { NextResponse } from "next/server";
import { ServiceError } from "@/lib/services/errors";

export { isUniqueViolation } from "@/lib/db/errors";

/**
 * Logs the real error server-side and returns a generic response so internal
 * details (DB errors, stack messages, upstream failures) never leak to clients.
 */
export function serverError(context: string, error: unknown): NextResponse {
  console.error(`${context}:`, error);
  return NextResponse.json({ error: "Internal server error" }, { status: 500 });
}

/**
 * Maps expected service-layer failures (validation, not found, conflict) to
 * their HTTP responses; anything unexpected falls through to `serverError`.
 */
export function handleServiceError(context: string, error: unknown): NextResponse {
  if (error instanceof ServiceError) {
    return NextResponse.json({ error: error.message }, { status: error.status });
  }
  return serverError(context, error);
}

export function rateLimited(
  retryAfterSeconds: number,
  message = "Too many requests. Please try again later."
): NextResponse {
  return NextResponse.json(
    { error: message },
    {
      status: 429,
      headers: { "Retry-After": String(Math.max(1, retryAfterSeconds)) },
    }
  );
}
