import fs from "node:fs";
import path from "node:path";

export interface MigrationResult {
  driver: "postgres-js" | "pglite";
  folder: string;
}

/**
 * Applies all pending Drizzle migrations from `drizzle/`.
 *
 * - With `DATABASE_URL`: connects with postgres-js and runs migrations there.
 * - Without `DATABASE_URL` in production: throws (never touches PGlite).
 * - Without `DATABASE_URL` in development: applies them to the local PGlite
 *   data directory (same file the dev server uses).
 */
export async function runMigrations(): Promise<MigrationResult> {
  const folder = path.join(process.cwd(), "drizzle");
  if (!fs.existsSync(path.join(folder, "meta", "_journal.json"))) {
    throw new Error(`No Drizzle migrations found in ${folder}`);
  }

  const databaseUrl = process.env.DATABASE_URL?.trim();

  if (databaseUrl) {
    const postgres = (await import("postgres")).default;
    const { drizzle } = await import("drizzle-orm/postgres-js");
    const { migrate } = await import("drizzle-orm/postgres-js/migrator");

    const client = postgres(databaseUrl, { max: 1, onnotice: () => {} });
    try {
      const db = drizzle(client);
      await migrate(db, { migrationsFolder: folder });
    } finally {
      await client.end({ timeout: 5 });
    }
    return { driver: "postgres-js", folder };
  }

  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "DATABASE_URL is required in production. Refusing to fall back to embedded PGlite."
    );
  }

  const { PGlite } = await import("@electric-sql/pglite");
  const { drizzle } = await import("drizzle-orm/pglite");
  const { migrate } = await import("drizzle-orm/pglite/migrator");

  const dataDir = process.env.PGLITE_DATA_DIR?.trim() || path.join(process.cwd(), ".data", "pglite");
  fs.mkdirSync(dataDir, { recursive: true });

  const client = new PGlite(dataDir);
  try {
    const db = drizzle(client);
    await migrate(db, { migrationsFolder: folder });
  } finally {
    await client.close();
  }
  return { driver: "pglite", folder };
}
