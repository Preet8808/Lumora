-- Rollback for drizzle/0000_init.sql.
-- Drops every Lumora table and the Drizzle migration journal. Destructive:
-- all application data is removed.
DROP TABLE IF EXISTS "api_keys" CASCADE;
DROP TABLE IF EXISTS "notes" CASCADE;
DROP TABLE IF EXISTS "item_collections" CASCADE;
DROP TABLE IF EXISTS "item_tags" CASCADE;
DROP TABLE IF EXISTS "collections" CASCADE;
DROP TABLE IF EXISTS "tags" CASCADE;
DROP TABLE IF EXISTS "saved_items" CASCADE;
DROP TABLE IF EXISTS "users" CASCADE;
DROP SCHEMA IF EXISTS "drizzle" CASCADE;
