import { createHash, randomBytes } from "crypto";

export const API_KEY_PREFIX = "lmr_";
const API_KEY_PREFIX_DISPLAY_LENGTH = 12; // "lmr_" + 8 random characters
const API_KEY_RANDOM_BYTES = 32;

/** Generates a new high-entropy API token. Shown to the user exactly once. */
export function generateApiKeyToken(): string {
  return `${API_KEY_PREFIX}${randomBytes(API_KEY_RANDOM_BYTES).toString("base64url")}`;
}

/**
 * API keys are high-entropy random tokens, so a plain SHA-256 digest is
 * sufficient for lookup (unlike user passwords). The plaintext token is never
 * stored in the database.
 */
export function hashApiKey(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** Non-sensitive display prefix stored alongside the hash. */
export function getApiKeyDisplayPrefix(token: string): string {
  return token.slice(0, API_KEY_PREFIX_DISPLAY_LENGTH);
}
