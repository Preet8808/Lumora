import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import path from "node:path";
import * as schema from "./schema";
import type { DbClient } from "./index";

export const TEST_MIGRATIONS_FOLDER = path.join(process.cwd(), "drizzle");

/** Creates an isolated, ephemeral in-memory Postgres (PGlite) bootstrapped from `drizzle/`. */
export async function createTestDb(): Promise<{ client: PGlite; db: DbClient }> {
  const client = new PGlite();
  const db = drizzle(client, { schema });
  await migrate(db, { migrationsFolder: TEST_MIGRATIONS_FOLDER });
  return { client, db };
}

export async function createTestUser(db: DbClient, id: string): Promise<void> {
  await db
    .insert(schema.users)
    .values({ id, email: `${id}@test.local`, name: id })
    .onConflictDoNothing();
}
