-- PR4 (Phase 4): distinguish reading-time estimates from known durations so
-- "Quick Wins" only surfaces items with a real, known length. Idempotent.
ALTER TABLE "saved_items" ADD COLUMN IF NOT EXISTS "duration_is_estimate" boolean DEFAULT false NOT NULL;
