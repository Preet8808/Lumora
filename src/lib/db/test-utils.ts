import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import type { Logger } from "drizzle-orm";
import path from "node:path";
import * as schema from "./schema";
import type { DbClient } from "./index";

export const TEST_MIGRATIONS_FOLDER = path.join(process.cwd(), "drizzle");

export interface CreateTestDbOptions {
  /** Optional Drizzle logger used by query-count sanity tests. */
  logger?: Logger;
}

/** Creates an isolated, ephemeral in-memory Postgres (PGlite) bootstrapped from `drizzle/`. */
export async function createTestDb(
  options: CreateTestDbOptions = {}
): Promise<{ client: PGlite; db: DbClient }> {
  const client = new PGlite();
  const db = drizzle(client, { schema, logger: options.logger });
  await migrate(db, { migrationsFolder: TEST_MIGRATIONS_FOLDER });
  return { client, db };
}

export async function createTestUser(db: DbClient, id: string): Promise<void> {
  await db
    .insert(schema.users)
    .values({ id, email: `${id}@test.local`, name: id })
    .onConflictDoNothing();
}
