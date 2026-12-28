-- Rollback for drizzle/0002_duration_estimate.sql.
ALTER TABLE "saved_items" DROP COLUMN IF EXISTS "duration_is_estimate";
