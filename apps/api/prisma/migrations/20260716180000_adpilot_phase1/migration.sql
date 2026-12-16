-- AdPilot Phase 1 schema (PDD)

CREATE TYPE "RecommendationType" AS ENUM ('SCALE', 'PAUSE', 'REFRESH', 'FIX');
CREATE TYPE "RecommendationStatus" AS ENUM ('PENDING', 'APPROVED', 'DISMISSED', 'EXECUTED', 'ROLLED_BACK', 'FAILED');
CREATE TYPE "PulseRelevance" AS ENUM ('AFFECTS_YOU', 'WORTH_WATCHING', 'LOW');
CREATE TYPE "StoreProvider" AS ENUM ('SHOPIFY', 'MANUAL');
CREATE TYPE "CreativeAngle" AS ENUM ('PROBLEM_SOLUTION', 'SOCIAL_PROOF', 'OFFER_LED', 'BRAND_STORY', 'UGC_TESTIMONIAL', 'UNKNOWN');

CREATE TABLE "economics_configs" (
    "id" TEXT NOT NULL,
    "organization_id" TEXT NOT NULL,
    "margin_percent" DOUBLE PRECISION,
    "cogs_mode" TEXT,
    "breakeven_roas" DOUBLE PRECISION,
    "target_cpa" DOUBLE PRECISION,
    "currency" TEXT NOT NULL DEFAULT 'USD',
    "spend_cap_daily" DOUBLE PRECISION,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "economics_configs_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "economics_configs_organization_id_key" ON "economics_configs"("organization_id");

CREATE TABLE "store_connections" (
    "id" TEXT NOT NULL,
    "organization_id" TEXT NOT NULL,
    "provider" "StoreProvider" NOT NULL DEFAULT 'SHOPIFY',
    "shop_domain" TEXT,
    "status" TEXT NOT NULL DEFAULT 'disconnected',
    "access_token_enc" TEXT,
    "last_synced_at" TIMESTAMP(3),
    "metadata" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "store_connections_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "store_connections_organization_id_idx" ON "store_connections"("organization_id");

CREATE TABLE "recommendations" (
    "id" TEXT NOT NULL,
    "organization_id" TEXT NOT NULL,
    "meta_account_id" TEXT,
    "type" "RecommendationType" NOT NULL,
    "status" "RecommendationStatus" NOT NULL DEFAULT 'PENDING',
    "title" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "evidence" TEXT NOT NULL,
    "why" TEXT NOT NULL,
    "change_payload" JSONB NOT NULL,
    "change_summary" TEXT NOT NULL,
    "risk_level" TEXT NOT NULL,
    "risk_notes" TEXT NOT NULL,
    "reversible" BOOLEAN NOT NULL DEFAULT true,
    "resets_learning" BOOLEAN NOT NULL DEFAULT false,
    "estimated_monthly_impact_usd" DOUBLE PRECISION,
    "campaign_meta_id" TEXT,
    "ad_set_meta_id" TEXT,
    "before_state" JSONB,
    "after_state" JSONB,
    "outcome_summary" TEXT,
    "outcome_positive" BOOLEAN,
    "outcome_measured_at" TIMESTAMP(3),
    "dismissed_at" TIMESTAMP(3),
    "approved_at" TIMESTAMP(3),
    "executed_at" TIMESTAMP(3),
    "rolled_back_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "recommendations_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "recommendations_organization_id_status_created_at_idx" ON "recommendations"("organization_id", "status", "created_at");
CREATE INDEX "recommendations_organization_id_meta_account_id_status_idx" ON "recommendations"("organization_id", "meta_account_id", "status");

CREATE TABLE "auto_apply_rules" (
    "id" TEXT NOT NULL,
    "organization_id" TEXT NOT NULL,
    "campaign_meta_id" TEXT,
    "recommendation_type" "RecommendationType" NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "auto_apply_rules_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "auto_apply_rules_organization_id_campaign_meta_id_recommendatio_key" ON "auto_apply_rules"("organization_id", "campaign_meta_id", "recommendation_type");
CREATE INDEX "auto_apply_rules_organization_id_idx" ON "auto_apply_rules"("organization_id");

CREATE TABLE "pulse_items" (
    "id" TEXT NOT NULL,
    "organization_id" TEXT,
    "external_key" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "published_at" TIMESTAMP(3) NOT NULL,
    "relevance" "PulseRelevance" NOT NULL DEFAULT 'LOW',
    "impact_summary" TEXT,
    "action_href" TEXT,
    "source_url" TEXT,
    "metadata" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "pulse_items_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "pulse_items_organization_id_external_key_key" ON "pulse_items"("organization_id", "external_key");
CREATE INDEX "pulse_items_organization_id_relevance_published_at_idx" ON "pulse_items"("organization_id", "relevance", "published_at");

CREATE TABLE "watchdog_settings" (
    "id" TEXT NOT NULL,
    "organization_id" TEXT NOT NULL,
    "meta_account_id" TEXT NOT NULL,
    "entity_type" TEXT NOT NULL,
    "entity_meta_id" TEXT NOT NULL,
    "setting_key" TEXT NOT NULL,
    "intended_value" TEXT NOT NULL,
    "current_value" TEXT,
    "last_changed_at" TIMESTAMP(3),
    "last_changed_by" TEXT,
    "locked" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "watchdog_settings_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "watchdog_settings_organization_id_meta_account_id_entity_meta__key" ON "watchdog_settings"("organization_id", "meta_account_id", "entity_meta_id", "setting_key");
CREATE INDEX "watchdog_settings_organization_id_meta_account_id_idx" ON "watchdog_settings"("organization_id", "meta_account_id");

CREATE TABLE "competitor_watchlist" (
    "id" TEXT NOT NULL,
    "organization_id" TEXT NOT NULL,
    "page_id" TEXT NOT NULL,
    "page_name" TEXT NOT NULL,
    "page_url" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "last_checked_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "competitor_watchlist_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "competitor_watchlist_organization_id_page_id_key" ON "competitor_watchlist"("organization_id", "page_id");
CREATE INDEX "competitor_watchlist_organization_id_idx" ON "competitor_watchlist"("organization_id");

CREATE TABLE "instant_audits" (
    "id" TEXT NOT NULL,
    "organization_id" TEXT NOT NULL,
    "meta_account_id" TEXT,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "findings" JSONB,
    "score" INTEGER,
    "completed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "instant_audits_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "instant_audits_organization_id_created_at_idx" ON "instant_audits"("organization_id", "created_at");

CREATE TABLE "tracking_health_snapshots" (
    "id" TEXT NOT NULL,
    "organization_id" TEXT NOT NULL,
    "meta_account_id" TEXT,
    "pixel_configured" BOOLEAN NOT NULL DEFAULT false,
    "capi_configured" BOOLEAN NOT NULL DEFAULT false,
    "dedup_healthy" BOOLEAN,
    "meta_purchases_7d" INTEGER,
    "store_purchases_7d" INTEGER,
    "mismatch_pct" DOUBLE PRECISION,
    "status" TEXT NOT NULL DEFAULT 'unknown',
    "details" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tracking_health_snapshots_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "tracking_health_snapshots_organization_id_created_at_idx" ON "tracking_health_snapshots"("organization_id", "created_at");

CREATE TABLE "creative_intelligence_meta" (
    "id" TEXT NOT NULL,
    "organization_id" TEXT NOT NULL,
    "meta_ad_id" TEXT NOT NULL,
    "angle" "CreativeAngle" NOT NULL DEFAULT 'UNKNOWN',
    "format" TEXT NOT NULL DEFAULT 'unknown',
    "hook_type" TEXT,
    "health_state" TEXT,
    "days_live" INTEGER,
    "baseline_ctr" DOUBLE PRECISION,
    "baseline_cpa" DOUBLE PRECISION,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "creative_intelligence_meta_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "creative_intelligence_meta_organization_id_meta_ad_id_key" ON "creative_intelligence_meta"("organization_id", "meta_ad_id");
CREATE INDEX "creative_intelligence_meta_organization_id_angle_idx" ON "creative_intelligence_meta"("organization_id", "angle");

ALTER TABLE "economics_configs" ADD CONSTRAINT "economics_configs_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "store_connections" ADD CONSTRAINT "store_connections_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "recommendations" ADD CONSTRAINT "recommendations_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "auto_apply_rules" ADD CONSTRAINT "auto_apply_rules_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "pulse_items" ADD CONSTRAINT "pulse_items_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "watchdog_settings" ADD CONSTRAINT "watchdog_settings_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "competitor_watchlist" ADD CONSTRAINT "competitor_watchlist_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "instant_audits" ADD CONSTRAINT "instant_audits_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "tracking_health_snapshots" ADD CONSTRAINT "tracking_health_snapshots_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
