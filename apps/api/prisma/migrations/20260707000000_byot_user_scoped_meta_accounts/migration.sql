-- BYOT isolation: a pasted Meta token belongs to one SaaS user. Do not let
-- organization-wide uniqueness cause another user in the same org to overwrite
-- or read that user's Meta connection rows.

DROP INDEX IF EXISTS "facebook_accounts_organization_id_facebook_user_id_key";
DROP INDEX IF EXISTS "meta_accounts_organization_id_meta_account_id_key";

CREATE UNIQUE INDEX IF NOT EXISTS "facebook_accounts_organization_id_user_id_facebook_user_id_key"
  ON "facebook_accounts"("organization_id", "user_id", "facebook_user_id");

CREATE UNIQUE INDEX IF NOT EXISTS "meta_accounts_organization_id_user_id_meta_account_id_key"
  ON "meta_accounts"("organization_id", "user_id", "meta_account_id");
