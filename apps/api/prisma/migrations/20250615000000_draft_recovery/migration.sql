-- Add draft recovery fields to upload_jobs
ALTER TABLE "upload_jobs" ADD COLUMN IF NOT EXISTS "wizard_state" JSONB;
ALTER TABLE "upload_jobs" ADD COLUMN IF NOT EXISTS "draft_checkpoint" JSONB;
ALTER TABLE "upload_jobs" ADD COLUMN IF NOT EXISTS "last_error" TEXT;
