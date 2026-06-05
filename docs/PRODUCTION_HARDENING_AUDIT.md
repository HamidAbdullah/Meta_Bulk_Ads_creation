# Phase 1.5 — Production Hardening Audit

**Meta Ad Studio** · Organization multi-tenant architecture (Phase 1)  
**Audit date:** June 2026  
**Scope:** Production readiness for real customer onboarding. No Stripe. No landing pages.

---

## Executive summary

Phase 1 organization tenancy is **functionally in place** and the current dev database passes all tenant integrity checks (0 orphaned rows, 0 cross-tenant mismatches). However, the platform is **not yet production-ready** without completing PostgreSQL migration, enforcing `NOT NULL` tenant constraints, hardening secrets and token storage, and closing several API scoping gaps.

**Implemented during this audit:**
- `TOKEN_ENCRYPTION_KEY` mandatory at startup in production (`main.ts` + `TokenEncryptionService`)
- `JWT_SECRET` minimum length enforced in production
- Tenant audit script: `pnpm --filter @bulk-ads/api audit:tenant`
- WebSocket security unit tests (`job-progress.gateway.spec.ts`)

---

## 1. Production Hardening Report

### 1.1 Database — tenant protection by model

| Model | `organizationId` | FK to Organization | Tenant protection | Notes |
|-------|------------------|--------------------|-------------------|-------|
| **Organization** | N/A (root) | — | ✅ Root tenant | |
| **OrganizationMember** | Required | ✅ Cascade | ✅ | Membership boundary |
| **Subscription** | Required | ✅ Cascade | ✅ | Billing-ready shell |
| **UsageRecord** | Required | ✅ Cascade | ✅ | Not enforced in app yet |
| **FacebookAccount** | Optional ⚠️ | ✅ Cascade | ⚠️ Partial | Nullable during migration |
| **MetaBusiness** | Optional ⚠️ | ✅ Cascade | ⚠️ Partial | |
| **MetaAccount** | Optional ⚠️ | ✅ Cascade | ⚠️ Partial | `accessToken` column — see security |
| **Campaign** | Optional ⚠️ | ✅ Cascade | ⚠️ Partial | |
| **UploadJob** | Optional ⚠️ | ✅ Cascade | ⚠️ Partial | Indexed `(organizationId, status)` |
| **CreativeGroup** | Optional ⚠️ | ✅ Cascade | ⚠️ Partial | |
| **Asset** | Optional ⚠️ | ❌ **No FK** | 🔴 **Gap** | Column only — no Prisma relation |
| **MetaCreative** | Optional ⚠️ | ❌ **No FK** | 🔴 **Gap** | Column only |
| **MetaAd** | Optional ⚠️ | ❌ **No FK** | 🔴 **Gap** | Column only |
| **MetaAdAccount** | None | Via FacebookAccount | ⚠️ Indirect | Tenant isolation via parent |
| **FacebookPage** | None | Via FacebookAccount | ⚠️ Indirect | |
| **InstagramAccount** | None | Via FacebookAccount | ⚠️ Indirect | |
| **AdSet** | None | Via Campaign | ⚠️ Indirect | Must verify campaign org in API |
| **JobLog** | None | Via UploadJob | ⚠️ Indirect | Access only through job endpoints |
| **User** | N/A | Platform identity | ✅ | Not tenant data |
| **RefreshToken** | N/A | User-scoped | ✅ | Platform session |
| **UserMetaAppSettings** | N/A | User-scoped | ⚠️ | Per-user Meta app creds, not org |
| **AuditLog** | N/A | Platform | ✅ | Intentionally global |
| **SystemSetting** | N/A | Platform | ✅ | |
| **DeadLetterJob** | N/A | Queue infra | ⚠️ | Payload may contain job IDs — no org filter |

### Tables missing direct tenant protection

**Critical (add FK + NOT NULL in Phase 2):**
- `assets.organization_id`
- `meta_creatives.organization_id`
- `meta_ads.organization_id`

**Indirect-only (acceptable if API always walks parent chain):**
- `meta_ad_accounts`, `facebook_pages`, `instagram_accounts`, `ad_sets`, `job_logs`

**Platform-global by design (no orgId needed):**
- `users`, `roles`, `permissions`, `refresh_tokens`, `audit_logs`, `system_settings`

### 1.2 Live audit results (current dev DB)

Run: `pnpm --filter @bulk-ads/api audit:tenant`

```
tenantNullCounts: all 0
crossTenantJobMismatch: 0
crossTenantCampaignMismatch: 0
facebook: total 2 (ACTIVE: 1, REVOKED: 1)
orphaned / duplicate / stale: 0
usersWithoutOrg: 0
orgsWithoutSub: 0
```

✅ No orphaned tenant records in current environment.  
⚠️ Nullable schema still allows **new** rows without `organizationId` if application code regresses.

### 1.3 Foreign key enforcement

Prisma relations enforce FKs on all declared `@relation` fields. **SQLite and PostgreSQL both honor these** when migrations are applied correctly.

**Gaps:**
- `Asset`, `MetaCreative`, `MetaAd` have `organizationId` columns **without** `@relation` — database will not reject invalid org IDs.
- `UploadJob.userId` has FK to User but **no composite check** that user belongs to same org as job.

### 1.4 Cross-tenant reference risk

Verified queries found **0** jobs/campaigns whose `organizationId` disagrees with their linked `MetaAccount.organizationId`.

**Residual risk:** A malicious or buggy `create` could attach a job to another org's `metaAccountId` if the service layer skips validation. Job creation **does** validate today; keep integration tests for this path.

---

## 2. PostgreSQL Migration Checklist

### Pre-migration

- [ ] Change `schema.prisma` `provider` from `sqlite` to `postgresql`
- [ ] Set production `DATABASE_URL` (SSL required)
- [ ] Export SQLite data or run `org:migrate` on fresh Postgres after import
- [ ] Run `pnpm audit:tenant` on staging Postgres — all null counts must be 0
- [ ] Provision Redis for BullMQ (required for prod workers)

### SQLite incompatibilities

| Area | SQLite (dev) | PostgreSQL (prod) | Risk |
|------|--------------|-------------------|------|
| Provider | `file:./dev.db` | Connection string + pool | Medium |
| UUID defaults | `@default(uuid())` | Use `uuid()` or app-generated | Low |
| JSON columns | Stored as text | Native `jsonb` | Low — Prisma abstracts |
| Boolean | 0/1 | `boolean` | Low |
| DateTime | ISO strings | `timestamptz` recommended | Medium — set TZ=UTC |
| Nullable unique | `@@unique([organizationId, metaAccountId])` with null org | PG: multiple NULLs allowed in unique | **High** until NOT NULL |
| Concurrent writes | File lock | MVCC | **High** for job pipeline |
| `enum` types | Emulated | Native enums | Low — Prisma migrate handles |
| Raw queries in audit script | SQLite syntax | Works on PG for current queries | Low |

### Fields likely to fail or need attention during migration

1. **`organizationId` nullable + unique constraints** — PostgreSQL allows multiple `(NULL, metaAccountId)` duplicates. **Fix:** backfill then `ALTER COLUMN SET NOT NULL`.
2. **`MetaAccount.accessToken`** — may contain mix of encrypted blobs and legacy plaintext. Migration won't fail but **decrypt errors** possible at runtime.
3. **`validation_report` JSON** — large payloads; consider `jsonb` + size monitoring.
4. **`DeadLetterJob.payload` JSON** — unbounded growth; add retention policy.
5. **Index rebuild** — recreate all `@@index` on Postgres; add missing indexes (see below).

### Index recommendations (PostgreSQL)

```sql
-- High value for tenant list queries
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_meta_accounts_org_active
  ON meta_accounts (organization_id, is_active);

CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_campaigns_org_updated
  ON campaigns (organization_id, updated_at DESC);

CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_facebook_accounts_org_status
  ON facebook_accounts (organization_id, token_status);

CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_creative_groups_org_status
  ON creative_groups (organization_id, status);

CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_assets_org_upload_status
  ON assets (organization_id, upload_status);

-- Refresh token cleanup
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_refresh_tokens_expires
  ON refresh_tokens (expires_at);
```

### Performance recommendations

- Use **PgBouncer** (transaction mode) between API/workers and Postgres
- Set `connection_limit` in Prisma datasource for API vs worker pools separately
- Enable `slow_query` logging (>100ms) on tenant list endpoints
- Move job file storage to S3 (already supported via `storageKey`) — don't store binaries in DB
- Redis: separate instances or key prefixes for cache vs BullMQ
- Consider read replica for dashboard metrics (`/metrics/dashboard`) at scale

### Migration runbook

1. Snapshot SQLite / export users and tenant data
2. Deploy Postgres + Redis infrastructure
3. `prisma migrate deploy` against empty Postgres
4. `pnpm org:migrate` (or custom ETL)
5. `pnpm audit:tenant` — verify zeros
6. `pnpm prisma:seed` — platform roles only on empty perm tables
7. Smoke test: login → Meta connect → create job → WebSocket subscribe
8. Cutover DNS; keep SQLite snapshot 30 days

---

## 3. Security Audit

### 3.1 JWT

| Control | Status | Detail |
|---------|--------|--------|
| Signed with `JWT_SECRET` | ✅ | Passport JWT strategy |
| Expiration enforced | ✅ | `ignoreExpiration: false` |
| `orgId` in payload | ✅ | Issued by `AuthTokenService` |
| Live membership check | ✅ | `JwtStrategy` → `buildAuthContext()` rebuilds permissions each request |
| Org switch in token vs DB | ⚠️ | Token `orgId` not compared to payload; DB default org always wins — OK for single-org, fix for multi-org |
| Algorithm | ⚠️ | Default HS256 — acceptable; document rotation procedure |
| Secret strength (prod) | ✅ **Fixed** | `assertProductionSecrets()` requires ≥32 chars |

### 3.2 Refresh tokens

| Control | Status | Detail |
|---------|--------|--------|
| Opaque random token | ✅ | 48-byte hex |
| Expiry stored | ✅ | `expiresAt` |
| Rotation on refresh | ✅ | Old token deleted on use |
| Reuse detection | ❌ | Stolen token could be replayed once if not yet used |
| Per-user limit | ❌ | Unlimited active refresh tokens |
| HttpOnly cookie option | ❌ | Client stores in localStorage (XSS risk) |
| Revoke all on password change | ❌ | Not implemented |

### 3.3 Meta / Facebook tokens

| Control | Status | Detail |
|---------|--------|--------|
| Facebook token encrypted at rest | ✅ | `FacebookAccount.accessTokenEncrypted` via AES-256-GCM |
| Page tokens encrypted | ✅ | When present |
| MetaAccount.accessToken | ⚠️ | Sync writes encrypted blob; `getAccessToken` falls back to plaintext for legacy rows |
| System token in prod | ✅ | Blocked |
| Token in API responses | ✅ | Not returned in list endpoints |
| Org isolation on token use | ✅ | Resolved via org-scoped Facebook account lookup |

### 3.4 Encryption keys

| Control | Status | Detail |
|---------|--------|--------|
| `TOKEN_ENCRYPTION_KEY` prod mandatory | ✅ **Fixed** | `main.ts` + `TokenEncryptionService.onModuleInit` |
| No JWT fallback in prod | ✅ **Fixed** | Dev-only fallback to `JWT_SECRET` |
| Key rotation procedure | ❌ | Not documented — requires re-encrypt pass |
| Separate keys per env | ⚠️ | Operational responsibility |

### 3.5 Application security

| Control | Status |
|---------|--------|
| Helmet | ✅ |
| CORS configured | ✅ |
| Global JWT guard | ✅ |
| Permissions guard | ✅ |
| Throttler module imported | ⚠️ Verify routes use `@Throttle` |
| Public Facebook debug endpoint | 🔴 `GET /auth/facebook/debug` exposes config hints |
| Swagger `/api/docs` | ⚠️ Disable or protect in production |
| CSRF module present | ⚠️ Not wired globally for API (Bearer auth mitigates) |

---

## 4. Facebook Account Cleanup Report

**Current data (dev DB):**

| Metric | Count |
|--------|------:|
| Total Facebook accounts | 2 |
| ACTIVE | 1 |
| REVOKED | 1 |
| EXPIRED (not marked REVOKED) | 0 |
| Stale ACTIVE (>90 days no sync) | 0 |
| Orphaned (no organizationId) | 0 |
| Duplicate (org + facebookUserId) | 0 |
| Connected but zero ad accounts | 0 |

### Cleanup strategy (recommendations only — no auto-delete)

#### REVOKED accounts (1 found)
- **Keep** for audit trail 90 days, then archive.
- **Recommend:** Soft-delete flag `disconnectedAt` instead of hard delete (schema addition Phase 2).
- **Action:** Ensure UI does not offer REVOKED accounts for activation; API already filters by org.

#### Stale ACTIVE accounts
- **Criteria:** `tokenStatus = ACTIVE` AND `lastSyncedAt < now() - 90 days` (or null + `updatedAt` stale).
- **Recommend:** Background job → set `tokenStatus = EXPIRED`, notify org admin to reconnect.
- **Do not delete** tokens until admin confirms disconnect.

#### Duplicate accounts
- **Criteria:** Same `(organizationId, facebookUserId)` — prevented by unique constraint when `organizationId` is NOT NULL.
- **Recommend:** Merge script: keep newest `lastSyncedAt`, reassign child rows, mark old as REVOKED.

#### Orphaned accounts
- **Criteria:** `organizationId IS NULL`.
- **Recommend:** Run `pnpm org:migrate` — maps via `userId` to default org.

#### Expired but not REVOKED
- **Criteria:** `tokenExpiresAt < now()` AND `tokenStatus != REVOKED`.
- **Recommend:** Scheduled task: update status to `EXPIRED`, attempt long-lived refresh once, then prompt reconnect.

### Suggested admin script (Phase 2, manual approval)

```
audit:facebook → JSON report
cleanup:facebook --dry-run → lists candidates
cleanup:facebook --mark-expired → status only, no deletes
```

---

## 5. WebSocket Security

| Check | Status |
|-------|--------|
| JWT required on connect | ✅ |
| Missing token → disconnect | ✅ |
| Missing `orgId` → disconnect | ✅ |
| `subscribe` calls `assertJobInOrg` | ✅ |
| Wrong org → error event, no join | ✅ |
| Automated tests | ✅ 7 tests in `job-progress.gateway.spec.ts` |

**Remaining gap:** No E2E test with real Socket.IO client and two orgs. Recommend Phase 2 integration test.

---

## 6. API Security — endpoint review

### Organization-scoped ✅ (uses `user.orgId`)

| Method | Path | Service filter |
|--------|------|----------------|
| GET/POST | `/jobs/*` | `organizationId` |
| GET | `/creatives` | `organizationId` |
| GET | `/metrics/dashboard` | `organizationId` |
| GET/POST | `/campaigns/*` | `organizationId` |
| POST | `/upload/jobs/:id/*` | `organizationId` |
| GET/POST/DELETE | `/meta/*` (except app-settings) | `organizationId` |

### Platform-scoped ✅ (super admin)

| Method | Path | Permission |
|--------|------|------------|
| GET | `/admin/audit-logs` | `platform:logs:read` |
| GET/PATCH | `/users/*` | `platform:users:*` |

### Public (intentional) ✅

| Method | Path |
|--------|------|
| POST | `/auth/register`, `/login`, `/refresh`, `/logout`, `/facebook` |
| GET | `/auth/facebook/debug` ⚠️ |
| GET | `/health` |

### Endpoints requiring manual review 🔍

| Method | Path | Issue | Recommendation |
|--------|------|-------|----------------|
| GET | `/meta/app-settings` | Scoped to `user.id`, not org | Move to org-level settings or document as personal dev override |
| POST | `/meta/app-settings` | Same | Org OWNER/ADMIN only; one app per org in prod |
| GET | `/auth/me` | Returns default org only | OK for Phase 1; extend for org switcher |
| GET | `/jobs/:id/logs` | Uses org permission `logs:read` | OK for org admins; confirm not platform logs |
| POST | `/auth/facebook` | Public; creates user + org | Rate limit + CAPTCHA at scale |
| GET | `/auth/facebook/debug` | **Leaks config diagnostics** | Disable when `NODE_ENV=production` |
| — | `/api/docs` Swagger | Open API surface | Protect with auth or disable in prod |
| Workers/queue | Internal job processors | Use `uploadJob.organizationId` | ✅ Updated; add null guard |

### Permissions guard gap

Endpoints **without** `@RequirePermissions` only require authentication. Currently limited to `/auth/me`. Acceptable.

---

## 7. SaaS Readiness Scores

Scores are **0–100** relative to production SaaS for agency customers.

| Dimension | Score | Rationale |
|-----------|------:|-----------|
| **Architecture** | **78** | Org tenancy live; nullable tenant FKs; child tables lack direct org FK |
| **Security** | **72** | Secrets enforced; WebSocket tested; refresh tokens + debug endpoint gaps |
| **Scalability** | **58** | SQLite dev; Postgres/Redis not prod-deployed; no horizontal worker docs |
| **Billing readiness** | **42** | Subscription + UsageRecord models; no Stripe, no plan enforcement |
| **Agency readiness** | **38** | Single default org per user; no invites, no multi-org switcher |
| **Production readiness** | **65** | Tenant audit clean; PG migration + NOT NULL + ops runbook still required |

**Overall Phase 1.5 readiness: 59/100** — suitable for **controlled beta** with ops monitoring; not yet for open public launch.

---

## 8. Remaining critical risks

| # | Risk | Severity | Mitigation |
|---|------|----------|------------|
| 1 | Nullable `organizationId` allows tenant leaks on code regression | **Critical** | Phase 2: NOT NULL migration + CI audit |
| 2 | `Asset` / `MetaCreative` / `MetaAd` org columns without FK | **High** | Add `@relation` + FK constraints |
| 3 | PostgreSQL not production-deployed | **High** | Follow migration checklist |
| 4 | `GET /auth/facebook/debug` public in prod | **High** | Gate on `NODE_ENV !== production` |
| 5 | Refresh tokens in localStorage | **Medium** | HttpOnly cookies + CSRF for web |
| 6 | MetaAccount token encryption inconsistency | **Medium** | Re-encrypt migration + remove plaintext fallback |
| 7 | No rate limiting on `/auth/*` | **Medium** | Enable `@nestjs/throttler` on auth routes |
| 8 | `UserMetaAppSettings` per-user not per-org | **Medium** | Org-level Meta app config for agencies |
| 9 | Dead letter queue without tenant context | **Low** | Include `organizationId` in payload metadata |
| 10 | No automated API tenant isolation E2E tests | **Medium** | Phase 2 test suite |

---

## 9. Recommended Phase 2 roadmap

### P0 — Before public customers
1. PostgreSQL + Redis production deployment
2. `organizationId NOT NULL` on all tenant tables
3. Add Organization FK relations on Asset, MetaCreative, MetaAd
4. Disable `/auth/facebook/debug` and Swagger in production
5. Rate limit auth endpoints
6. API integration tests: cross-tenant access must return 403/404

### P1 — SaaS maturity
7. Org member invite + role management API/UI
8. Multi-org membership + org switcher (JWT org selection)
9. Refresh token reuse detection + session list/revoke
10. Facebook account lifecycle job (EXPIRED marking, admin notifications)
11. Encrypt-all Meta tokens migration
12. Usage metering hooks (`UsageRecord` increment on job create/ad publish)

### P2 — Agency & billing (when approved)
13. Stripe subscription integration
14. Plan limits enforcement (jobs/month, ad accounts)
15. Agency parent org + client sub-orgs
16. Landing page + self-serve signup funnel

---

## Appendix — operational commands

```bash
# Tenant + Facebook integrity audit
pnpm --filter @bulk-ads/api audit:tenant

# Backfill organizations (idempotent)
pnpm --filter @bulk-ads/api org:migrate

# Security unit tests
pnpm --filter @bulk-ads/api test -- --testPathPattern="job-progress|local.config"

# Production secret validation (local dry-run)
NODE_ENV=production JWT_SECRET=$(openssl rand -hex 32) \
  TOKEN_ENCRYPTION_KEY=$(openssl rand -hex 32) \
  node -e "require('./dist/config/local.config').assertProductionSecrets(); console.log('OK')"
```

---

*Related: [SAAS_ORG_MIGRATION.md](./SAAS_ORG_MIGRATION.md)*
