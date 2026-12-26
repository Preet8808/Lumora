/**
 * Lightweight in-memory fixed-window rate limiter.
 *
 * Scope: single server instance. On serverless platforms each instance keeps
 * its own counters, so this is best-effort abuse protection. Swap the Map for
 * a shared store (e.g. Upstash/Redis) before relying on it for billing or
 * hard guarantees.
 */

interface Bucket {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, Bucket>();
const MAX_BUCKETS = 10_000;

function prune(now: number): void {
  for (const [key, bucket] of buckets) {
    if (bucket.resetAt <= now) buckets.delete(key);
  }
  while (buckets.size >= MAX_BUCKETS) {
    const oldest = buckets.keys().next().value;
    if (oldest === undefined) break;
    buckets.delete(oldest);
  }
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

/**
 * Consumes one unit from the bucket identified by `key`. Creates the bucket
 * on first use.
 */
export function consumeRateLimit(
  key: string,
  limit: number,
  windowMs: number
): RateLimitResult {
  const now = Date.now();
  if (!buckets.has(key) && buckets.size >= MAX_BUCKETS) prune(now);

  const existing = buckets.get(key);
  if (!existing || existing.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, remaining: Math.max(0, limit - 1), retryAfterSeconds: 0 };
  }

  existing.count += 1;
  if (existing.count > limit) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
    };
  }

  return {
    allowed: true,
    remaining: limit - existing.count,
    retryAfterSeconds: 0,
  };
}

export interface FailureState {
  count: number;
  retryAfterSeconds: number;
}

/**
 * Records a failed attempt (e.g. bad password) and returns the number of
 * failures in the current window plus time until the window resets.
 */
export function recordFailure(key: string, windowMs: number): FailureState {
  const now = Date.now();
  if (!buckets.has(key) && buckets.size >= MAX_BUCKETS) prune(now);

  const existing = buckets.get(key);
  if (!existing || existing.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return { count: 1, retryAfterSeconds: Math.ceil(windowMs / 1000) };
  }

  existing.count += 1;
  return {
    count: existing.count,
    retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
  };
}

/** Returns the number of recorded failures in the active window. */
export function getFailureState(key: string): FailureState {
  const now = Date.now();
  const existing = buckets.get(key);
  if (!existing || existing.resetAt <= now) {
    return { count: 0, retryAfterSeconds: 0 };
  }
  return {
    count: existing.count,
    retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
  };
}

export function clearKey(key: string): void {
  buckets.delete(key);
}

/** Test helper: clears all counters. */
export function resetAllRateLimits(): void {
  buckets.clear();
}

/**
 * Best-effort client IP for rate limiting. Only trust proxy headers when the
 * app runs behind a proxy (Vercel sets these). Never use this for authz.
 */
export function getClientIp(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = headers.get("x-real-ip")?.trim();
  return realIp || "unknown";
}
