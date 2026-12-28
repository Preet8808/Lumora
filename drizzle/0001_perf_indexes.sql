-- PR3 (Phase 5): composite indexes for paginated listing, dashboard queries,
-- stats aggregation and status-filtered feeds. Idempotent for safe re-runs.
CREATE INDEX IF NOT EXISTS "saved_items_user_status_saved_idx" ON "saved_items" USING btree ("user_id","status","saved_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "saved_items_user_saved_idx" ON "saved_items" USING btree ("user_id","saved_at" DESC NULLS LAST);
