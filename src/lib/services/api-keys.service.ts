import { randomUUID } from "crypto";
import { and, desc, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { apiKeys, users } from "@/lib/db/schema";
import {
  API_KEY_PREFIX,
  generateApiKeyToken,
  getApiKeyDisplayPrefix,
  hashApiKey,
} from "@/lib/security/api-key";

export interface ApiKeySummary {
  id: string;
  name: string;
  prefix: string;
  createdAt: Date;
  lastUsedAt: Date | null;
  expiresAt: Date | null;
}

function toSummary(row: {
  id: string;
  name: string;
  prefix: string;
  createdAt: Date;
  lastUsedAt: Date | null;
  expiresAt: Date | null;
}): ApiKeySummary {
  return {
    id: row.id,
    name: row.name,
    prefix: row.prefix,
    createdAt: row.createdAt,
    lastUsedAt: row.lastUsedAt,
    expiresAt: row.expiresAt,
  };
}

/**
 * Creates an API key. The plaintext token is returned once and never stored;
 * only its SHA-256 hash and a short display prefix are persisted.
 */
export async function createApiKey(
  userId: string,
  name: string,
  expiresInDays?: number | null
): Promise<{ token: string; apiKey: ApiKeySummary }> {
  const db = await getDb();
  const token = generateApiKeyToken();
  const expiresAt =
    expiresInDays && expiresInDays > 0
      ? new Date(Date.now() + expiresInDays * 24 * 60 * 60 * 1000)
      : null;

  const [row] = await db
    .insert(apiKeys)
    .values({
      id: randomUUID(),
      userId,
      name,
      keyHash: hashApiKey(token),
      prefix: getApiKeyDisplayPrefix(token),
      expiresAt,
      createdAt: new Date(),
    })
    .returning({
      id: apiKeys.id,
      name: apiKeys.name,
      prefix: apiKeys.prefix,
      createdAt: apiKeys.createdAt,
      lastUsedAt: apiKeys.lastUsedAt,
      expiresAt: apiKeys.expiresAt,
    });

  return { token, apiKey: toSummary(row) };
}

export async function listApiKeys(userId: string): Promise<ApiKeySummary[]> {
  const db = await getDb();
  const rows = await db
    .select({
      id: apiKeys.id,
      name: apiKeys.name,
      prefix: apiKeys.prefix,
      createdAt: apiKeys.createdAt,
      lastUsedAt: apiKeys.lastUsedAt,
      expiresAt: apiKeys.expiresAt,
    })
    .from(apiKeys)
    .where(eq(apiKeys.userId, userId))
    .orderBy(desc(apiKeys.createdAt));

  return rows.map(toSummary);
}

export async function revokeApiKey(apiKeyId: string, userId: string): Promise<boolean> {
  const db = await getDb();
  const deleted = await db
    .delete(apiKeys)
    .where(and(eq(apiKeys.id, apiKeyId), eq(apiKeys.userId, userId)))
    .returning({ id: apiKeys.id });

  return deleted.length > 0;
}

/**
 * Resolves a bearer token to its owning user. Keys are save-only (only the
 * extension save endpoint accepts them) and expire when `expiresAt` passes.
 */
export async function authenticateApiKey(
  token: string
): Promise<{ userId: string; apiKeyId: string } | null> {
  if (!token.startsWith(API_KEY_PREFIX) || token.length > 200) return null;

  const db = await getDb();
  // Join users so keys belonging to deleted accounts are rejected even if
  // foreign-key cascades were bypassed or not yet applied.
  const [record] = await db
    .select({
      id: apiKeys.id,
      userId: apiKeys.userId,
      expiresAt: apiKeys.expiresAt,
    })
    .from(apiKeys)
    .innerJoin(users, eq(apiKeys.userId, users.id))
    .where(eq(apiKeys.keyHash, hashApiKey(token)))
    .limit(1);

  if (!record) return null;
  if (record.expiresAt && new Date(record.expiresAt).getTime() <= Date.now()) {
    return null;
  }

  try {
    await db
      .update(apiKeys)
      .set({ lastUsedAt: new Date() })
      .where(eq(apiKeys.id, record.id));
  } catch (error) {
    // Usage tracking must not break authentication.
    console.error("Failed to update API key lastUsedAt:", error);
  }

  return { userId: record.userId, apiKeyId: record.id };
}
