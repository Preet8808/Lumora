import { describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import fs from "node:fs";
import path from "node:path";

const MIGRATIONS_FOLDER = path.join(process.cwd(), "drizzle");
const DOWN_SQL = fs.readFileSync(
  path.join(MIGRATIONS_FOLDER, "down", "0000_init.down.sql"),
  "utf8"
);
const PERF_DOWN_SQL = fs.readFileSync(
  path.join(MIGRATIONS_FOLDER, "down", "0001_perf_indexes.down.sql"),
  "utf8"
);
const ESTIMATE_UP_SQL = fs.readFileSync(
  path.join(MIGRATIONS_FOLDER, "0002_duration_estimate.sql"),
  "utf8"
);
const ESTIMATE_DOWN_SQL = fs.readFileSync(
  path.join(MIGRATIONS_FOLDER, "down", "0002_duration_estimate.down.sql"),
  "utf8"
);

const PERF_INDEXES = ["saved_items_user_status_saved_idx", "saved_items_user_saved_idx"];

const APP_TABLES = [
  "api_keys",
  "collections",
  "item_collections",
  "item_tags",
  "notes",
  "saved_items",
  "tags",
  "users",
];

async function runMigrator(client: PGlite): Promise<void> {
  const db = drizzle(client);
  await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
}

async function listTables(client: PGlite): Promise<string[]> {
  const result = await client.query<{ table_name: string }>(
    "select table_name from information_schema.tables where table_schema = 'public' order by table_name"
  );
  return result.rows.map((row) => row.table_name);
}

async function listIndexes(client: PGlite): Promise<string[]> {
  const result = await client.query<{ indexname: string }>(
    "select indexname from pg_indexes where schemaname = 'public'"
  );
  return result.rows.map((row) => row.indexname);
}

async function listConstraints(client: PGlite): Promise<string[]> {
  const result = await client.query<{ conname: string }>(
    "select conname from pg_constraint where connamespace = 'public'::regnamespace"
  );
  return result.rows.map((row) => row.conname);
}

async function listSavedItemColumns(client: PGlite): Promise<string[]> {
  const result = await client.query<{ column_name: string }>(
    "select column_name from information_schema.columns where table_name = 'saved_items' order by column_name"
  );
  return result.rows.map((row) => row.column_name);
}

describe("drizzle migrations", () => {
  it("applies from empty, survives a down/up cycle and is idempotent", async () => {
    const client = new PGlite();
    try {
      await runMigrator(client);
      expect(await listTables(client)).toEqual(APP_TABLES);

      const indexes = await listIndexes(client);
      expect(indexes).toEqual(
        expect.arrayContaining([
          "api_keys_key_hash_unique",
          "collections_user_name_unique",
          "notes_item_unique",
          "saved_items_user_url_unique",
          "tags_user_name_unique",
          ...PERF_INDEXES,
        ])
      );

      const constraints = await listConstraints(client);
      expect(constraints).toEqual(
        expect.arrayContaining([
          "saved_items_status_check",
          "saved_items_type_check",
          "saved_items_progress_check",
          "saved_items_duration_check",
        ])
      );

      // 0002 adds a non-null estimate flag defaulting to false.
      expect(await listSavedItemColumns(client)).toContain("duration_is_estimate");
      const estimateColumn = await client.query<{
        column_name: string;
        is_nullable: string;
        column_default: string | null;
      }>(
        "select column_name, is_nullable, column_default from information_schema.columns where table_name = 'saved_items' and column_name = 'duration_is_estimate'"
      );
      expect(estimateColumn.rows).toEqual([
        { column_name: "duration_is_estimate", is_nullable: "NO", column_default: "false" },
      ]);

      // Re-running migrations on an up-to-date database is a no-op.
      await runMigrator(client);
      expect(await listTables(client)).toEqual(APP_TABLES);

      // 0002 up SQL is idempotent on its own (safe re-run).
      await client.exec(ESTIMATE_UP_SQL);
      expect(await listSavedItemColumns(client)).toContain("duration_is_estimate");

      // Rolling back 0001 drops only the perf indexes and is re-runnable.
      await client.exec(PERF_DOWN_SQL);
      const afterPerfDown = await listIndexes(client);
      expect(afterPerfDown).not.toContain("saved_items_user_status_saved_idx");
      expect(afterPerfDown).not.toContain("saved_items_user_saved_idx");
      expect(afterPerfDown).toContain("saved_items_user_url_unique");
      await client.exec(PERF_DOWN_SQL);

      // Rolling back 0002 drops only the estimate column and is re-runnable.
      await client.exec(ESTIMATE_DOWN_SQL);
      expect(await listSavedItemColumns(client)).not.toContain("duration_is_estimate");
      expect(await listSavedItemColumns(client)).toContain("duration");
      await client.exec(ESTIMATE_DOWN_SQL);
      expect(await listSavedItemColumns(client)).not.toContain("duration_is_estimate");

      // Down migration removes every app table (and the Drizzle journal).
      await client.exec(DOWN_SQL);
      expect(await listTables(client)).toEqual([]);

      // Up migration can be re-applied cleanly after a rollback.
      await runMigrator(client);
      expect(await listTables(client)).toEqual(APP_TABLES);
      expect(await listIndexes(client)).toContain("saved_items_user_url_unique");
      expect(await listIndexes(client)).toEqual(expect.arrayContaining(PERF_INDEXES));
      expect(await listSavedItemColumns(client)).toContain("duration_is_estimate");
    } finally {
      await client.close();
    }
  });

  it("upgrades a legacy database: adds columns/constraints and dedupes while preserving links", async () => {
    const client = new PGlite();
    try {
      // Legacy schema as created by the removed hand-written `initTables`:
      // no unique indexes, no CHECK constraints, no stars/language columns and
      // an older api_keys shape.
      await client.exec(`
        CREATE TABLE users (
          id TEXT PRIMARY KEY,
          name TEXT,
          email TEXT UNIQUE NOT NULL,
          password_hash TEXT,
          image TEXT,
          token_version INTEGER NOT NULL DEFAULT 0,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        CREATE TABLE saved_items (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          url TEXT NOT NULL,
          title TEXT NOT NULL,
          description TEXT,
          domain TEXT NOT NULL,
          type TEXT NOT NULL DEFAULT 'website',
          thumbnail_url TEXT,
          favicon_url TEXT,
          author TEXT,
          duration INTEGER,
          status TEXT NOT NULL DEFAULT 'INBOX',
          is_favorite BOOLEAN NOT NULL DEFAULT FALSE,
          progress INTEGER NOT NULL DEFAULT 0,
          saved_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        CREATE TABLE tags (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          name TEXT NOT NULL,
          color TEXT DEFAULT '#6366f1',
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        CREATE INDEX tags_user_name_idx ON tags(user_id, name);
        CREATE TABLE item_tags (
          item_id TEXT NOT NULL REFERENCES saved_items(id) ON DELETE CASCADE,
          tag_id TEXT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
          PRIMARY KEY (item_id, tag_id)
        );
        CREATE TABLE collections (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          name TEXT NOT NULL,
          description TEXT,
          color TEXT DEFAULT '#3b82f6',
          icon TEXT DEFAULT 'folder',
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        CREATE TABLE item_collections (
          item_id TEXT NOT NULL REFERENCES saved_items(id) ON DELETE CASCADE,
          collection_id TEXT NOT NULL REFERENCES collections(id) ON DELETE CASCADE,
          PRIMARY KEY (item_id, collection_id)
        );
        CREATE TABLE notes (
          id TEXT PRIMARY KEY,
          item_id TEXT NOT NULL REFERENCES saved_items(id) ON DELETE CASCADE,
          content TEXT NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
        CREATE INDEX notes_item_idx ON notes(item_id);
        CREATE TABLE api_keys (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          key_hash TEXT NOT NULL,
          name TEXT NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        INSERT INTO users (id, email) VALUES ('u1', 'u1@test.local'), ('u2', 'u2@test.local');

        -- Duplicate tags for u1 differing only in case; u2 legitimately has its own.
        INSERT INTO tags (id, user_id, name, created_at) VALUES
          ('t1', 'u1', 'React', '2024-01-01T00:00:00Z'),
          ('t2', 'u1', 'react', '2024-02-01T00:00:00Z'),
          ('t3', 'u2', 'React', '2024-01-01T00:00:00Z');

        INSERT INTO collections (id, user_id, name, created_at) VALUES
          ('c1', 'u1', 'Backend', '2024-01-01T00:00:00Z'),
          ('c2', 'u1', 'backend', '2024-02-01T00:00:00Z');

        -- s2 is the most recently updated duplicate of s1 and carries invalid enum/progress values.
        INSERT INTO saved_items (id, user_id, url, title, domain, type, status, progress, duration, updated_at) VALUES
          ('s1', 'u1', 'https://dupe.test/a', 'older title', 'dupe.test', 'website', 'INBOX', 10, 5, '2024-01-01T00:00:00Z'),
          ('s2', 'u1', 'https://dupe.test/a', 'newer title', 'dupe.test', 'weird', 'BOGUS', 250, 5, '2024-03-01T00:00:00Z'),
          ('s3', 'u1', 'https://dupe.test/b', 'article', 'dupe.test', 'article', 'INBOX', -5, 10, '2024-01-01T00:00:00Z'),
          ('s4', 'u1', 'https://dupe.test/c', 'finished', 'dupe.test', 'youtube', 'FINISHED', 100, -10, '2024-01-01T00:00:00Z'),
          ('s5', 'u2', 'https://dupe.test/a', 'same url other user', 'dupe.test', 'website', 'INBOX', 0, NULL, '2024-01-01T00:00:00Z');

        -- Links pointing at duplicate tags/items must survive the merge on the surviving rows.
        INSERT INTO item_tags (item_id, tag_id) VALUES ('s1', 't1'), ('s3', 't2');
        INSERT INTO item_collections (item_id, collection_id) VALUES ('s1', 'c1'), ('s3', 'c2');

        -- Two notes for the same item: only the most recently updated one survives.
        INSERT INTO notes (id, item_id, content, created_at, updated_at) VALUES
          ('n1', 's3', 'old note', '2024-01-01T00:00:00Z', '2024-01-01T00:00:00Z'),
          ('n2', 's3', 'latest note', '2024-02-01T00:00:00Z', '2024-02-01T00:00:00Z');

        -- Duplicate API key hash: the oldest key survives.
        INSERT INTO api_keys (id, user_id, key_hash, name, created_at) VALUES
          ('k1', 'u1', 'hash-1', 'key', '2024-01-01T00:00:00Z'),
          ('k2', 'u1', 'hash-1', 'key dup', '2024-02-01T00:00:00Z');
      `);

      await runMigrator(client);

      // No-op when run again (journal already records the migration).
      await runMigrator(client);

      const tags = await client.query<{ id: string }>("select id from tags order by id");
      expect(tags.rows.map((r) => r.id)).toEqual(["t1", "t3"]);

      const collections = await client.query<{ id: string }>("select id from collections order by id");
      expect(collections.rows.map((r) => r.id)).toEqual(["c1"]);

      const items = await client.query<{
        id: string;
        title: string;
        status: string;
        type: string;
        progress: number;
        duration: number | null;
        duration_is_estimate: boolean;
      }>(
        "select id, title, status, type, progress, duration, duration_is_estimate from saved_items order by id"
      );
      expect(items.rows).toEqual([
        { id: "s2", title: "newer title", status: "INBOX", type: "website", progress: 100, duration: 5, duration_is_estimate: false },
        { id: "s3", title: "article", status: "INBOX", type: "article", progress: 0, duration: 10, duration_is_estimate: false },
        { id: "s4", title: "finished", status: "FINISHED", type: "youtube", progress: 100, duration: null, duration_is_estimate: false },
        { id: "s5", title: "same url other user", status: "INBOX", type: "website", progress: 0, duration: null, duration_is_estimate: false },
      ]);

      // stars/language default to NULL; duration_is_estimate defaults to false.
      const newColumns = await client.query<{ column_name: string }>(
        "select column_name from information_schema.columns where table_name = 'saved_items' and column_name in ('stars', 'language', 'duration_is_estimate')"
      );
      expect(newColumns.rows.map((r) => r.column_name).sort()).toEqual([
        "duration_is_estimate",
        "language",
        "stars",
      ]);

      // item/tag links were re-pointed to the surviving rows before duplicates were removed.
      const tagLinks = await client.query<{ item_id: string; tag_id: string }>(
        "select item_id, tag_id from item_tags order by item_id, tag_id"
      );
      expect(tagLinks.rows).toEqual([
        { item_id: "s2", tag_id: "t1" },
        { item_id: "s3", tag_id: "t1" },
      ]);

      const collectionLinks = await client.query<{ item_id: string; collection_id: string }>(
        "select item_id, collection_id from item_collections order by item_id, collection_id"
      );
      expect(collectionLinks.rows).toEqual([
        { item_id: "s2", collection_id: "c1" },
        { item_id: "s3", collection_id: "c1" },
      ]);

      const survivingNotes = await client.query<{ id: string; content: string }>(
        "select id, content from notes"
      );
      expect(survivingNotes.rows).toEqual([{ id: "n2", content: "latest note" }]);

      const keys = await client.query<{ id: string; prefix: string; expires_at: string | null }>(
        "select id, prefix, expires_at from api_keys"
      );
      expect(keys.rows).toEqual([{ id: "k1", prefix: "", expires_at: null }]);

      // The new constraints reject violations from this point on.
      await expect(
        client.exec(
          "INSERT INTO tags (id, user_id, name) VALUES ('tx', 'u1', 'REACT')"
        )
      ).rejects.toThrow();
      await expect(
        client.exec(
          "INSERT INTO saved_items (id, user_id, url, title, domain) VALUES ('sx', 'u1', 'https://dupe.test/a', 'dup', 'dupe.test')"
        )
      ).rejects.toThrow();
      await expect(
        client.exec("INSERT INTO notes (id, item_id, content) VALUES ('nx', 's3', 'dup')")
      ).rejects.toThrow();
      await expect(
        client.exec(
          "INSERT INTO saved_items (id, user_id, url, title, domain, progress) VALUES ('sy', 'u1', 'https://new.test', 'x', 'new.test', 101)"
        )
      ).rejects.toThrow();
      await expect(
        client.exec(
          "INSERT INTO saved_items (id, user_id, url, title, domain, status) VALUES ('sz', 'u1', 'https://new2.test', 'x', 'new2.test', 'NOPE')"
        )
      ).rejects.toThrow();
      await expect(
        client.exec(
          "INSERT INTO saved_items (id, user_id, url, title, domain, type) VALUES ('sw', 'u1', 'https://new3.test', 'x', 'new3.test', 'nope')"
        )
      ).rejects.toThrow();

      const constraints = await listConstraints(client);
      expect(constraints).toEqual(
        expect.arrayContaining([
          "saved_items_status_check",
          "saved_items_type_check",
          "saved_items_progress_check",
          "saved_items_duration_check",
        ])
      );
      expect(await listIndexes(client)).not.toContain("tags_user_name_idx");
      expect(await listIndexes(client)).not.toContain("notes_item_idx");
      // PR3 composite indexes are created on upgraded databases too.
      expect(await listIndexes(client)).toEqual(expect.arrayContaining(PERF_INDEXES));
    } finally {
      await client.close();
    }
  });
});
