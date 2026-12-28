import { z } from "zod";

const MIN_AUTH_SECRET_LENGTH = 32;

// Secrets that have previously been committed or shipped in examples.
// They must never be accepted, otherwise sessions are forgeable.
const KNOWN_LEAKED_SECRETS = new Set([
  "lumora-super-secret-key-32-chars-long-minimum!",
  "lumora-development-secret-key-32-characters-minimum-for-local-runs",
  "lumora-production-secure-random-secret-key-32-chars-minimum",
]);

const PLACEHOLDER_PATTERN = /replace|change[-_]?me|your[-_]?secret|example|placeholder|generate|todo/i;

const authSecretSchema = z.string().superRefine((secret, ctx) => {
  if (!secret) {
    ctx.addIssue({
      code: "custom",
      message:
        "AUTH_SECRET is not set. Generate one with `node -e \"console.log(require('crypto').randomBytes(32).toString('hex'))\"` and add it to .env.local.",
    });
    return;
  }

  if (secret.length < MIN_AUTH_SECRET_LENGTH) {
    ctx.addIssue({
      code: "custom",
      message: `AUTH_SECRET must be at least ${MIN_AUTH_SECRET_LENGTH} characters long.`,
    });
    return;
  }

  if (KNOWN_LEAKED_SECRETS.has(secret) || PLACEHOLDER_PATTERN.test(secret)) {
    ctx.addIssue({
      code: "custom",
      message: "AUTH_SECRET is a known or placeholder value. Generate a fresh random secret.",
    });
  }
});

export function isProduction(): boolean {
  return process.env.NODE_ENV === "production";
}

/**
 * Returns the JWT signing key, failing fast when it is missing, weak or a
 * known placeholder. Never falls back to a hardcoded secret.
 */
export function getAuthSecret(): Uint8Array {
  const parsed = authSecretSchema.safeParse(process.env.AUTH_SECRET?.trim() ?? "");
  if (!parsed.success) {
    throw new Error(parsed.error.issues[0]?.message ?? "Invalid AUTH_SECRET");
  }
  return new TextEncoder().encode(parsed.data);
}

/**
 * Startup assertion called from instrumentation.ts so a misconfigured server
 * refuses to boot instead of silently signing sessions with a weak key or,
 * in production, silently falling back to the embedded dev database.
 */
export function assertServerEnv(): void {
  getAuthSecret();
  if (isProduction() && !process.env.DATABASE_URL?.trim()) {
    throw new Error(
      "DATABASE_URL is required in production. Refusing to start without a PostgreSQL connection."
    );
  }
}
