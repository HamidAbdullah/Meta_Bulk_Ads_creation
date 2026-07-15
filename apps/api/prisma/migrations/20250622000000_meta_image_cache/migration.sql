-- Deduplicate Meta image uploads by content hash per org + ad account
CREATE TABLE IF NOT EXISTS "meta_image_cache" (
  "id" TEXT NOT NULL,
  "organization_id" TEXT NOT NULL,
  "meta_account_id" TEXT NOT NULL,
  "content_hash" TEXT NOT NULL,
  "meta_image_hash" TEXT NOT NULL,
  "filename" TEXT,
  "uploaded_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "meta_image_cache_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "meta_image_cache_organization_id_meta_account_id_content_hash_key"
  ON "meta_image_cache"("organization_id", "meta_account_id", "content_hash");

CREATE INDEX IF NOT EXISTS "meta_image_cache_organization_id_meta_account_id_idx"
  ON "meta_image_cache"("organization_id", "meta_account_id");

ALTER TABLE "meta_image_cache"
  ADD CONSTRAINT "meta_image_cache_organization_id_fkey"
  FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
