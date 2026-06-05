# PostgreSQL Database

All environments (local, staging, production) use **PostgreSQL 16**. SQLite is not supported.

## Connection URLs

| Variable | Purpose |
|----------|---------|
| `DATABASE_URL` | Pooled connection for the API/worker (includes `connection_limit`, `pool_timeout`) |
| `DIRECT_DATABASE_URL` | Direct connection for `prisma migrate` (bypasses pooler in production) |

### Local (Docker Compose)

```env
DATABASE_URL=postgresql://bulkads:bulkads@localhost:5432/bulkads?schema=public&connection_limit=10&pool_timeout=20&connect_timeout=10
DIRECT_DATABASE_URL=postgresql://bulkads:bulkads@localhost:5432/bulkads?schema=public
```

### Production

- Point `DATABASE_URL` at your connection pooler (PgBouncer, RDS Proxy, or Prisma Accelerate).
- Point `DIRECT_DATABASE_URL` at the primary Postgres instance for migrations only.
- `NODE_ENV=production` enforces both URLs and rejects SQLite.

## Quick Start

```bash
pnpm install
cp .env.example .env          # update DATABASE_URL if needed
pnpm local:setup              # starts Postgres, migrates, seeds
pnpm dev
```

Or step by step:

```bash
pnpm db:up                    # docker compose up -d postgres
pnpm db:wait                  # wait for port 5432
pnpm db:deploy                # prisma migrate deploy
pnpm db:seed                  # seed roles + admin user
pnpm db:validate              # verify engine + migrations
```

## Scripts

| Command | Description |
|---------|-------------|
| `pnpm db:up` | Start PostgreSQL container |
| `pnpm db:wait` | Wait until Postgres accepts connections |
| `pnpm db:migrate` | Create/apply dev migrations (`prisma migrate dev`) |
| `pnpm db:deploy` | Apply migrations in CI/production |
| `pnpm db:validate` | Check PostgreSQL engine, applied migrations, indexes |
| `pnpm db:seed` | Seed roles, permissions, admin user |

## Connection Pooling

Prisma manages a connection pool via URL parameters on `DATABASE_URL`:

- `connection_limit=10` — max connections per API instance
- `pool_timeout=20` — seconds to wait for a free connection
- `connect_timeout=10` — seconds to establish a new connection

`PrismaService` applies default pool params when they are missing.

For high-traffic production, place **PgBouncer** or **RDS Proxy** in front of Postgres and keep `DIRECT_DATABASE_URL` on the primary for migrations.

## Indexes

The schema includes indexes for:

- **Tenant isolation** — `organization_id` on jobs, accounts, campaigns, assets, creatives, ads
- **Job queries** — `(organization_id, status)`, `(status, created_at)`
- **Auth** — `refresh_tokens(user_id)`, `refresh_tokens(expires_at)`
- **Billing** — `subscriptions(stripe_customer_id)`, `subscriptions(status)`
- **Audit** — `audit_logs(created_at)`, `(user_id, created_at)`

## Production Readiness Checks

On startup the API:

1. Rejects missing or SQLite `DATABASE_URL` (all environments)
2. Requires `DIRECT_DATABASE_URL` when `NODE_ENV=production`
3. Validates PostgreSQL engine via `SELECT version()`
4. Ensures at least one migration is applied with no pending failures

Run manually: `pnpm db:validate`

## Migrating from SQLite

If you have an existing SQLite dev database:

1. Export data with `sqlite3` or re-seed with `pnpm db:seed`
2. Run org backfill if needed: `pnpm --filter @bulk-ads/api org:migrate`
3. Delete old files: `apps/api/prisma/dev.db`
