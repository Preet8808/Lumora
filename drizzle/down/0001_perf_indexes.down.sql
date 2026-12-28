-- Rollback for drizzle/0001_perf_indexes.sql.
DROP INDEX IF EXISTS "saved_items_user_status_saved_idx";
DROP INDEX IF EXISTS "saved_items_user_saved_idx";
