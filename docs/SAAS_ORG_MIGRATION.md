# Organization Multi-Tenant SaaS Migration

Phase 1 foundation for Meta Ad Studio: migrate from user-centric ownership to organization-based tenancy.

## Architecture

```mermaid
flowchart TB
  subgraph Platform
    SA[Platform Super Admin]
    U[User account]
  end

  subgraph Tenant["Organization (tenant boundary)"]
    OM[OrganizationMember]
    SUB[Subscription]
    USG[UsageRecord]
    MA[MetaAccount]
    FB[FacebookAccount]
    C[Campaign]
    J[UploadJob]
    CG[CreativeGroup]
  end

  U --> OM
  SA -.->|platform permissions only| Platform
  OM --> Tenant
  SUB --> Tenant
  MA --> Tenant
  FB --> Tenant
  C --> Tenant
  J --> Tenant
  CG --> Tenant
```

### Ownership model

| Before | After |
|--------|-------|
| User owns Meta accounts, jobs, campaigns | Organization owns all business data |
| JWT: user + global role permissions | JWT: user + `orgId` + org-scoped permissions |
| ADMIN sees all tenant data | SUPER_ADMIN: platform ops only; org data scoped by membership |

### Roles

**Platform (User.role)**

| Role | Purpose |
|------|---------|
| `SUPER_ADMIN` | Platform operator — users, roles, audit logs, system settings |
| `USER` | Default; permissions derived from organization membership |

**Organization (OrganizationMember.role)**

| Role | Scope |
|------|-------|
| `OWNER` | Full org access including billing (future) |
| `ADMIN` | Manage org resources, members (future), no platform access |
| `MEMBER` | Create/run jobs, connect Meta |
| `VIEWER` | Read-only jobs and metrics |

## JWT claims

```json
{
  "sub": "user-uuid",
  "email": "user@example.com",
  "roleId": "platform-role-id",
  "roleName": "USER",
  "orgId": "organization-uuid",
  "orgRole": "OWNER",
  "permissions": ["jobs:read", "jobs:write", "..."]
}
```

Permissions in the token are **organization-scoped** (from `ORG_ROLE_PERMISSIONS`), except platform super admins who receive owner-level org permissions for their default workspace.

## Authorization strategy

1. **JWT validation** — `JwtStrategy` rebuilds `AuthUser` via `OrganizationService.buildAuthContext()` on every request.
2. **Tenant queries** — all business endpoints filter by `user.orgId` (jobs, creatives, metrics, campaigns, Meta accounts).
3. **Platform routes** — `/admin/*`, `/users/*` require `platform:*` permissions (`PLATFORM_PERMISSIONS`).
4. **No cross-tenant bypass** — removed `roleName === 'ADMIN' ? {} : { userId }` patterns.
5. **WebSocket** — `subscribe` verifies job belongs to JWT `orgId` before joining room.

## Data migration

### Strategy (non-destructive)

For each existing user:

1. Create `Organization` named `{First Last} Workspace` (or `{email-prefix} Workspace`)
2. Create `OrganizationMember` with role `OWNER`, `isDefault: true`
3. Create `Subscription` with plan `FREE`, status `ACTIVE`
4. Backfill `organizationId` on tenant tables using existing `userId` linkage
5. Set `Organization.selectedMetaAccountId` from first selected ad account or first active Meta account

### Run migration

```bash
cd apps/api
npx prisma db push          # apply schema
npx prisma generate
pnpm org:migrate            # backfill existing data
pnpm prisma:seed            # SUPER_ADMIN + platform permissions
```

Script: `apps/api/prisma/migrate-organizations.ts` — idempotent, safe to re-run.

## WebSocket security

`JobProgressGateway` (`/jobs` namespace):

- Rejects connections without valid JWT containing `orgId`
- On `subscribe(jobId)`, calls `OrganizationService.assertJobInOrg(jobId, orgId)`
- Emits error to client if job is outside tenant boundary

## System token protection

`META_ALLOW_SYSTEM_TOKEN` is **ignored in production** (`NODE_ENV=production`):

- `isSystemTokenModeAllowed()` returns `false` in production
- `main.ts` throws on bootstrap if flag is set in production
- Prevents shared Meta assets across organizations

## PostgreSQL migration checklist

Current dev DB uses SQLite. Before production:

| Item | SQLite | PostgreSQL action |
|------|--------|-------------------|
| Provider | `provider = "sqlite"` | Change to `postgresql`, set `DATABASE_URL` |
| UUIDs | `@default(uuid())` | Compatible (use `gen_random_uuid()` or keep app-generated) |
| JSON fields | `Json` type | Native `jsonb` — no code change |
| Booleans | Works | Native `boolean` |
| DateTime | ISO strings | `timestamptz` recommended |
| Unique nullable | `organizationId` nullable during migration | After backfill, consider `NOT NULL` migration |
| Indexes | `@@index([organizationId, status])` | Recreate on Postgres |
| Concurrent writes | Single-file lock | Enable connection pooling (PgBouncer) |
| Migrations | `db push` in dev | Use `prisma migrate deploy` in CI/prod |
| Full-text / search | Limited | Add GIN indexes if needed later |

### Recommended prod steps

1. Provision PostgreSQL 15+
2. Update `schema.prisma` datasource to `postgresql`
3. `npx prisma migrate dev --name init_postgres` (or deploy existing migrations)
4. Run `pnpm org:migrate` on staging with production data snapshot
5. Verify orphan counts = 0
6. Add `NOT NULL` constraints on `organizationId` for tenant tables (Phase 2)
7. Enable Redis for BullMQ (already expected in prod)

## SaaS readiness report (post-migration)

| Capability | Status | Notes |
|------------|--------|-------|
| Organization model | ✅ Done | `Organization`, `OrganizationMember`, `Subscription`, `UsageRecord` |
| Tenant isolation | ✅ Done | Queries scoped by `organizationId` |
| JWT org context | ✅ Done | `orgId`, `orgRole` in token |
| Data backfill script | ✅ Done | `pnpm org:migrate` |
| WebSocket isolation | ✅ Done | Org ownership on subscribe |
| Platform vs org admin | ✅ Done | `SUPER_ADMIN` + `PLATFORM_PERMISSIONS` |
| System token blocked in prod | ✅ Done | Bootstrap guard |
| Stripe billing | ⏸ Deferred | Subscription model ready, no Stripe |
| Landing pages | ⏸ Deferred | — |
| Agency / multi-org users | ⏸ Deferred | Schema supports multiple memberships |
| Org member management UI | ⏸ Deferred | API foundation only |
| `organizationId NOT NULL` | ⏸ Phase 2 | Nullable during transition |
| PostgreSQL production | ⏸ Pending | Checklist above |

## Files changed (reference)

- `apps/api/prisma/schema.prisma` — org models + `organizationId` on tenant tables
- `packages/shared/src/constants.ts` — org roles and platform permissions
- `apps/api/src/modules/organization/` — provisioning and auth context
- `apps/api/src/modules/auth/auth-token.service.ts` — JWT with org claims
- `apps/api/prisma/migrate-organizations.ts` — data backfill
- `apps/api/src/modules/websocket/job-progress.gateway.ts` — secure subscribe
- `apps/web/src/stores/auth-store.ts` — `orgId`, `orgRole`, `orgName` on user
