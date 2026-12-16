-- The baseline migration calls this table `subscriptions`. The current Prisma
-- model calls it `organization_subscriptions`; migrate the existing table and
-- keep this migration safe for databases that already applied a partial billing
-- migration.
DO $$
BEGIN
  IF to_regclass('organization_subscriptions') IS NULL
     AND to_regclass('subscriptions') IS NOT NULL THEN
    ALTER TABLE "subscriptions" RENAME TO "organization_subscriptions";
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'BillingProvider') THEN
    CREATE TYPE "BillingProvider" AS ENUM ('INTERNAL', 'PADDLE', 'STRIPE', 'POLAR');
  ELSIF NOT EXISTS (
    SELECT 1 FROM pg_enum
    WHERE enumtypid = 'BillingProvider'::regtype AND enumlabel = 'POLAR'
  ) THEN
    ALTER TYPE "BillingProvider" ADD VALUE 'POLAR';
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'TrialStatus') THEN
    CREATE TYPE "TrialStatus" AS ENUM ('NONE', 'ACTIVE', 'EXPIRED', 'CONVERTED');
  END IF;
END $$;

ALTER TABLE "organization_subscriptions"
  ADD COLUMN IF NOT EXISTS "provider" "BillingProvider" NOT NULL DEFAULT 'INTERNAL',
  ADD COLUMN IF NOT EXISTS "paddle_customer_id" TEXT,
  ADD COLUMN IF NOT EXISTS "paddle_subscription_id" TEXT,
  ADD COLUMN IF NOT EXISTS "polar_customer_id" TEXT,
  ADD COLUMN IF NOT EXISTS "polar_subscription_id" TEXT,
  ADD COLUMN IF NOT EXISTS "polar_product_id" TEXT,
  ADD COLUMN IF NOT EXISTS "plan_definition_id" TEXT,
  ADD COLUMN IF NOT EXISTS "trial_start_date" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "trial_end_date" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "trial_status" "TrialStatus" NOT NULL DEFAULT 'NONE',
  ADD COLUMN IF NOT EXISTS "trial_used" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "canceled_at" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "paused_at" TIMESTAMP(3);

CREATE UNIQUE INDEX IF NOT EXISTS "organization_subscriptions_polar_subscription_id_key"
  ON "organization_subscriptions"("polar_subscription_id");
CREATE INDEX IF NOT EXISTS "organization_subscriptions_polar_customer_id_idx"
  ON "organization_subscriptions"("polar_customer_id");
CREATE INDEX IF NOT EXISTS "organization_subscriptions_status_idx"
  ON "organization_subscriptions"("status");
