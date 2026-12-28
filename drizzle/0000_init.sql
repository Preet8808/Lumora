-- Lumora initial migration (baseline for fresh databases + idempotent upgrade
-- for databases created before migrations existed).
--
-- Written to be safe to run against:
--   * an empty database (creates every table, constraint and index), and
--   * a legacy Lumora database created with `drizzle-kit push` (adds missing
--     columns/constraints/indexes, cleans up duplicate rows first).
-- Every statement is idempotent, so re-running after a partial failure is safe.
CREATE TABLE IF NOT EXISTS "api_keys" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"key_hash" text NOT NULL,
	"prefix" text DEFAULT '' NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_used_at" timestamp with time zone,
	"expires_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "collections" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"color" text DEFAULT '#3b82f6',
	"icon" text DEFAULT 'folder',
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "item_collections" (
	"item_id" text NOT NULL,
	"collection_id" text NOT NULL,
	CONSTRAINT "item_collections_item_id_collection_id_pk" PRIMARY KEY("item_id","collection_id")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "item_tags" (
	"item_id" text NOT NULL,
	"tag_id" text NOT NULL,
	CONSTRAINT "item_tags_item_id_tag_id_pk" PRIMARY KEY("item_id","tag_id")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "notes" (
	"id" text PRIMARY KEY NOT NULL,
	"item_id" text NOT NULL,
	"content" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "saved_items" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"url" text NOT NULL,
	"title" text NOT NULL,
	"description" text,
	"domain" text NOT NULL,
	"type" text DEFAULT 'website' NOT NULL,
	"thumbnail_url" text,
	"favicon_url" text,
	"author" text,
	"duration" integer,
	"stars" integer,
	"language" text,
	"status" text DEFAULT 'INBOX' NOT NULL,
	"is_favorite" boolean DEFAULT false NOT NULL,
	"progress" integer DEFAULT 0 NOT NULL,
	"saved_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "saved_items_status_check" CHECK ("saved_items"."status" in ('INBOX', 'WANT_TO_READ', 'IN_PROGRESS', 'FINISHED', 'ARCHIVED')),
	CONSTRAINT "saved_items_type_check" CHECK ("saved_items"."type" in ('youtube', 'github', 'reddit', 'article', 'website')),
	CONSTRAINT "saved_items_progress_check" CHECK ("saved_items"."progress" >= 0 and "saved_items"."progress" <= 100),
	CONSTRAINT "saved_items_duration_check" CHECK ("saved_items"."duration" is null or "saved_items"."duration" >= 0)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "tags" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"name" text NOT NULL,
	"color" text DEFAULT '#6366f1',
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "users" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text,
	"email" text NOT NULL,
	"password_hash" text,
	"image" text,
	"token_version" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_email_unique" UNIQUE("email")
);
--> statement-breakpoint
-- Columns added after the original schema (safe no-ops on fresh databases).
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "token_version" integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE "saved_items" ADD COLUMN IF NOT EXISTS "stars" integer;
--> statement-breakpoint
ALTER TABLE "saved_items" ADD COLUMN IF NOT EXISTS "language" text;
--> statement-breakpoint
ALTER TABLE "api_keys" ADD COLUMN IF NOT EXISTS "prefix" text DEFAULT '' NOT NULL;
--> statement-breakpoint
ALTER TABLE "api_keys" ADD COLUMN IF NOT EXISTS "last_used_at" timestamp with time zone;
--> statement-breakpoint
ALTER TABLE "api_keys" ADD COLUMN IF NOT EXISTS "expires_at" timestamp with time zone;
--> statement-breakpoint
-- Normalize legacy values that would violate the new CHECK constraints.
UPDATE "saved_items" SET "progress" = LEAST(GREATEST(COALESCE("progress", 0), 0), 100) WHERE "progress" IS NULL OR "progress" < 0 OR "progress" > 100;
--> statement-breakpoint
UPDATE "saved_items" SET "status" = 'INBOX' WHERE "status" IS NULL OR "status" NOT IN ('INBOX', 'WANT_TO_READ', 'IN_PROGRESS', 'FINISHED', 'ARCHIVED');
--> statement-breakpoint
UPDATE "saved_items" SET "type" = 'website' WHERE "type" IS NULL OR "type" NOT IN ('youtube', 'github', 'reddit', 'article', 'website');
--> statement-breakpoint
UPDATE "saved_items" SET "duration" = NULL WHERE "duration" < 0;
--> statement-breakpoint
UPDATE "saved_items" SET "stars" = GREATEST("stars", 0) WHERE "stars" < 0;
--> statement-breakpoint
-- Merge duplicate rows before unique indexes are created.
-- Tags: keep the oldest tag per (user, lower(name)) and re-point item links
-- from the duplicates to the surviving tag before deleting them.
INSERT INTO "item_tags" ("item_id", "tag_id")
SELECT DISTINCT it."item_id", keep."id"
FROM "item_tags" it
JOIN "tags" dup ON dup."id" = it."tag_id"
JOIN LATERAL (
  SELECT t2."id"
  FROM "tags" t2
  WHERE t2."user_id" = dup."user_id" AND lower(t2."name") = lower(dup."name")
  ORDER BY t2."created_at" ASC, t2."id" ASC
  LIMIT 1
) keep ON true
WHERE keep."id" <> dup."id"
ON CONFLICT DO NOTHING;
--> statement-breakpoint
DELETE FROM "tags" a USING "tags" b WHERE a."user_id" = b."user_id" AND lower(a."name") = lower(b."name") AND (a."created_at" > b."created_at" OR (a."created_at" = b."created_at" AND a."id" > b."id"));
--> statement-breakpoint
-- Collections: keep the oldest collection per (user, lower(name)) and re-point links.
INSERT INTO "item_collections" ("item_id", "collection_id")
SELECT DISTINCT ic."item_id", keep."id"
FROM "item_collections" ic
JOIN "collections" dup ON dup."id" = ic."collection_id"
JOIN LATERAL (
  SELECT c2."id"
  FROM "collections" c2
  WHERE c2."user_id" = dup."user_id" AND lower(c2."name") = lower(dup."name")
  ORDER BY c2."created_at" ASC, c2."id" ASC
  LIMIT 1
) keep ON true
WHERE keep."id" <> dup."id"
ON CONFLICT DO NOTHING;
--> statement-breakpoint
DELETE FROM "collections" a USING "collections" b WHERE a."user_id" = b."user_id" AND lower(a."name") = lower(b."name") AND (a."created_at" > b."created_at" OR (a."created_at" = b."created_at" AND a."id" > b."id"));
--> statement-breakpoint
-- Notes: keep only the most recently updated note per item.
DELETE FROM "notes" a USING "notes" b WHERE a."item_id" = b."item_id" AND (a."updated_at" < b."updated_at" OR (a."updated_at" = b."updated_at" AND a."id" < b."id"));
--> statement-breakpoint
-- Saved items: keep the most recently updated row per (user, url), re-pointing
-- tag/collection links from the removed duplicates to the surviving row.
INSERT INTO "item_tags" ("item_id", "tag_id")
SELECT DISTINCT winner."id", it."tag_id"
FROM "saved_items" loser
JOIN "saved_items" winner
  ON winner."user_id" = loser."user_id"
 AND winner."url" = loser."url"
 AND (winner."updated_at" > loser."updated_at"
      OR (winner."updated_at" = loser."updated_at" AND winner."id" > loser."id"))
JOIN "item_tags" it ON it."item_id" = loser."id"
ON CONFLICT DO NOTHING;
--> statement-breakpoint
INSERT INTO "item_collections" ("item_id", "collection_id")
SELECT DISTINCT winner."id", ic."collection_id"
FROM "saved_items" loser
JOIN "saved_items" winner
  ON winner."user_id" = loser."user_id"
 AND winner."url" = loser."url"
 AND (winner."updated_at" > loser."updated_at"
      OR (winner."updated_at" = loser."updated_at" AND winner."id" > loser."id"))
JOIN "item_collections" ic ON ic."item_id" = loser."id"
ON CONFLICT DO NOTHING;
--> statement-breakpoint
DELETE FROM "saved_items" a USING "saved_items" b WHERE a."user_id" = b."user_id" AND a."url" = b."url" AND (a."updated_at" < b."updated_at" OR (a."updated_at" = b."updated_at" AND a."id" < b."id"));
--> statement-breakpoint
-- API keys: hashes are unique; keep the oldest row if legacy duplicates exist.
DELETE FROM "api_keys" a USING "api_keys" b WHERE a."key_hash" = b."key_hash" AND (a."created_at" > b."created_at" OR (a."created_at" = b."created_at" AND a."id" > b."id"));
--> statement-breakpoint
DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'users_email_unique' AND conrelid = 'public.users'::regclass) THEN ALTER TABLE "users" ADD CONSTRAINT "users_email_unique" UNIQUE("email"); END IF; END $$;
--> statement-breakpoint
DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'api_keys_user_id_users_id_fk' AND conrelid = 'public.api_keys'::regclass) THEN ALTER TABLE "api_keys" ADD CONSTRAINT "api_keys_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action; END IF; END $$;
--> statement-breakpoint
DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'collections_user_id_users_id_fk' AND conrelid = 'public.collections'::regclass) THEN ALTER TABLE "collections" ADD CONSTRAINT "collections_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action; END IF; END $$;
--> statement-breakpoint
DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'item_collections_item_id_saved_items_id_fk' AND conrelid = 'public.item_collections'::regclass) THEN ALTER TABLE "item_collections" ADD CONSTRAINT "item_collections_item_id_saved_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."saved_items"("id") ON DELETE cascade ON UPDATE no action; END IF; END $$;
--> statement-breakpoint
DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'item_collections_collection_id_collections_id_fk' AND conrelid = 'public.item_collections'::regclass) THEN ALTER TABLE "item_collections" ADD CONSTRAINT "item_collections_collection_id_collections_id_fk" FOREIGN KEY ("collection_id") REFERENCES "public"."collections"("id") ON DELETE cascade ON UPDATE no action; END IF; END $$;
--> statement-breakpoint
DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'item_tags_item_id_saved_items_id_fk' AND conrelid = 'public.item_tags'::regclass) THEN ALTER TABLE "item_tags" ADD CONSTRAINT "item_tags_item_id_saved_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."saved_items"("id") ON DELETE cascade ON UPDATE no action; END IF; END $$;
--> statement-breakpoint
DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'item_tags_tag_id_tags_id_fk' AND conrelid = 'public.item_tags'::regclass) THEN ALTER TABLE "item_tags" ADD CONSTRAINT "item_tags_tag_id_tags_id_fk" FOREIGN KEY ("tag_id") REFERENCES "public"."tags"("id") ON DELETE cascade ON UPDATE no action; END IF; END $$;
--> statement-breakpoint
DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'notes_item_id_saved_items_id_fk' AND conrelid = 'public.notes'::regclass) THEN ALTER TABLE "notes" ADD CONSTRAINT "notes_item_id_saved_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."saved_items"("id") ON DELETE cascade ON UPDATE no action; END IF; END $$;
--> statement-breakpoint
DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'saved_items_user_id_users_id_fk' AND conrelid = 'public.saved_items'::regclass) THEN ALTER TABLE "saved_items" ADD CONSTRAINT "saved_items_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action; END IF; END $$;
--> statement-breakpoint
DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'tags_user_id_users_id_fk' AND conrelid = 'public.tags'::regclass) THEN ALTER TABLE "tags" ADD CONSTRAINT "tags_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action; END IF; END $$;
--> statement-breakpoint
DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'saved_items_status_check' AND conrelid = 'public.saved_items'::regclass) THEN ALTER TABLE "saved_items" ADD CONSTRAINT "saved_items_status_check" CHECK ("saved_items"."status" in ('INBOX', 'WANT_TO_READ', 'IN_PROGRESS', 'FINISHED', 'ARCHIVED')); END IF; END $$;
--> statement-breakpoint
DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'saved_items_type_check' AND conrelid = 'public.saved_items'::regclass) THEN ALTER TABLE "saved_items" ADD CONSTRAINT "saved_items_type_check" CHECK ("saved_items"."type" in ('youtube', 'github', 'reddit', 'article', 'website')); END IF; END $$;
--> statement-breakpoint
DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'saved_items_progress_check' AND conrelid = 'public.saved_items'::regclass) THEN ALTER TABLE "saved_items" ADD CONSTRAINT "saved_items_progress_check" CHECK ("saved_items"."progress" >= 0 and "saved_items"."progress" <= 100); END IF; END $$;
--> statement-breakpoint
DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'saved_items_duration_check' AND conrelid = 'public.saved_items'::regclass) THEN ALTER TABLE "saved_items" ADD CONSTRAINT "saved_items_duration_check" CHECK ("saved_items"."duration" is null or "saved_items"."duration" >= 0); END IF; END $$;
--> statement-breakpoint
DROP INDEX IF EXISTS "tags_user_name_idx";
--> statement-breakpoint
DROP INDEX IF EXISTS "notes_item_idx";
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "api_keys_user_idx" ON "api_keys" USING btree ("user_id");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "api_keys_key_hash_unique" ON "api_keys" USING btree ("key_hash");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "collections_user_idx" ON "collections" USING btree ("user_id");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "collections_user_name_unique" ON "collections" USING btree ("user_id",lower("name"));
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "item_collections_item_idx" ON "item_collections" USING btree ("item_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "item_collections_collection_idx" ON "item_collections" USING btree ("collection_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "item_tags_item_idx" ON "item_tags" USING btree ("item_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "item_tags_tag_idx" ON "item_tags" USING btree ("tag_id");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "notes_item_unique" ON "notes" USING btree ("item_id");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "saved_items_user_url_unique" ON "saved_items" USING btree ("user_id","url");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "saved_items_user_idx" ON "saved_items" USING btree ("user_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "saved_items_status_idx" ON "saved_items" USING btree ("status");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "saved_items_saved_at_idx" ON "saved_items" USING btree ("saved_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "saved_items_domain_idx" ON "saved_items" USING btree ("domain");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "saved_items_type_idx" ON "saved_items" USING btree ("type");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "saved_items_user_status_idx" ON "saved_items" USING btree ("user_id","status");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "tags_user_idx" ON "tags" USING btree ("user_id");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "tags_user_name_unique" ON "tags" USING btree ("user_id",lower("name"));
