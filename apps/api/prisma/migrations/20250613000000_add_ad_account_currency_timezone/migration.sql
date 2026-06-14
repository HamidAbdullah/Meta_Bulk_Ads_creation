-- AddColumn: currency and timezone to meta_ad_accounts
-- These fields were in the Prisma schema but missing from the database migration.

ALTER TABLE "meta_ad_accounts" ADD COLUMN IF NOT EXISTS "currency" TEXT;
ALTER TABLE "meta_ad_accounts" ADD COLUMN IF NOT EXISTS "timezone" TEXT;
