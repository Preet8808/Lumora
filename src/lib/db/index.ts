import * as schema from "./schema";
import path from "node:path";
import fs from "node:fs";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";

/**
 * Common typed database handle for both drivers (postgres-js in production,
 * PGlite in local development). `PgTransaction` extends `PgDatabase`, so a
 * transaction handle is accepted anywhere a `DbClient` is expected.
 */
export type DbClient = PgDatabase<PgQueryResultHKT, typeof schema>;

const MIGRATIONS_FOLDER = path.join(process.cwd(), "drizzle");
const DEFAULT_PGLITE_DIR = path.join(process.cwd(), ".data", "pglite");

const globalForDb = globalThis as typeof globalThis & {
  __lumoraDbPromise?: Promise<DbClient>;
};

function positiveInt(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

async function createDb(): Promise<DbClient> {
  const databaseUrl = process.env.DATABASE_URL?.trim();

  if (databaseUrl) {
    // A configured DATABASE_URL is authoritative: connection errors surface to
    // the caller instead of silently switching to another database.
    const postgres = (await import("postgres")).default;
    const { drizzle } = await import("drizzle-orm/postgres-js");
    const client = postgres(databaseUrl, {
      max: positiveInt(process.env.DATABASE_POOL_MAX, 10),
      idle_timeout: positiveInt(process.env.DATABASE_IDLE_TIMEOUT, 20),
      connect_timeout: positiveInt(process.env.DATABASE_CONNECT_TIMEOUT, 10),
    });
    return drizzle(client, { schema });
  }

  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "DATABASE_URL is required in production. Refusing to fall back to embedded PGlite."
    );
  }

  // Local development / tests only: embedded PGlite bootstrapped by running
  // the same committed Drizzle migrations used against Postgres.
  const { PGlite } = await import("@electric-sql/pglite");
  const { drizzle } = await import("drizzle-orm/pglite");
  const { migrate } = await import("drizzle-orm/pglite/migrator");

  const dataDir = process.env.PGLITE_DATA_DIR?.trim() || DEFAULT_PGLITE_DIR;
  fs.mkdirSync(dataDir, { recursive: true });

  const client = new PGlite(dataDir);
  const pgliteDb = drizzle(client, { schema });
  await migrate(pgliteDb, { migrationsFolder: MIGRATIONS_FOLDER });
  return pgliteDb;
}

/**
 * Returns the process-wide database client. The promise itself is cached so
 * concurrent first callers share one pool / PGlite instance; a failed
 * initialization is not cached and can be retried.
 */
export async function getDb(): Promise<DbClient> {
  if (!globalForDb.__lumoraDbPromise) {
    globalForDb.__lumoraDbPromise = createDb().catch((error: unknown) => {
      globalForDb.__lumoraDbPromise = undefined;
      throw error;
    });
  }
  return globalForDb.__lumoraDbPromise;
}
