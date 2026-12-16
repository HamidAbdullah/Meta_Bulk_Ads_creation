# MBA-001 Security & Complete Project Audit

Audit date: 2026-12-16

## Current status

The repository is a pnpm monorepo containing a NestJS API, Next.js application and landing site, shared TypeScript package, Prisma/PostgreSQL persistence, Redis/BullMQ workers, and Meta Marketing API integration. The checkout was already dirty with unrelated staged and unstaged product work; those changes were preserved.

This audit does not establish production readiness. A local PostgreSQL instance was unavailable, the requested Git branch could not be created because this managed checkout denies writes to `.git/refs`, and no real Meta operation was attempted.

## Security findings

- Tracked `.env` and `apps/api/.env` contained credential-shaped values for Meta, Supabase, Paddle, Firebase and token encryption. Values were not included in this report. Both files were removed from the working tree; the index still needs the deletion staged/committed when Git permissions allow. Treat all non-placeholder values as compromised and rotate them immediately.
- `.env` was present in repository history according to `git log --all -- .env`; history cleanup is still required after owner approval.
- `.gitignore` now excludes root and app-local environment files while retaining `.env.example`.
- Production guards reject weak JWT/encryption configuration and disable system-token mode in production.
- Facebook tokens are encrypted at rest with AES-256-GCM; Meta account access is scoped by organization and user in the reviewed services.
- Mock Meta mode defaults through local-development configuration. Production compose explicitly sets `MOCK_META=false`; verify deployment environment values independently before launch.
- Admin credit ledger and adjustment endpoints accepted an arbitrary organization ID for users with only the log-read permission. Fixed by requiring `isPlatformSuperAdmin` at the controller boundary.

## Functionality reviewed

Campaign creation and update, ad-set creation/update, upload-job creation, tenant-scoped job reads, token retrieval, Meta API abstraction, placement validation, retry/rate-limit handling, Prisma migrations, Redis/BullMQ composition, and local synchronous queue mode were inspected.

The ad-set route previously accepted a route campaign ID but used only the body campaign ID. Fixed by rejecting mismatches.

Remaining incomplete or conditional areas include nullable `organizationId` columns documented for a later migration phase, production Redis/database provisioning, and real Meta/Facebook verification. Real publishing was intentionally not tested.

## Credential rotation and history cleanup

1. Revoke and replace Meta system/user tokens, Meta app secret, Supabase service-role key, Paddle API credentials/tokens, JWT secret, token-encryption key, and any other non-placeholder local values.
2. Confirm Firebase and Meta OAuth credentials/domains are correct after rotation.
3. Remove `.env` from all reachable Git history with owner approval using an approved history-rewrite procedure, then force-push protected branches only through the repository owner’s change process.
4. Invalidate sessions/tokens encrypted with the old keys where applicable; database token re-encryption may be required after changing `TOKEN_ENCRYPTION_KEY`.
5. Review CI logs, issue comments, artifacts, deployment logs and backups for copies of the exposed values.

## Validation results

- `pnpm build`: passed for landing site, API and web builds. Warnings: stale Browserslist data and one edge-runtime static-generation warning.
- `pnpm -r test -- --runInBand`: failed because pnpm forwarded the Jest option to workspace scripts; use `pnpm -r test` or run Jest directly in the API package.
- `pnpm -r test`: passed — 7 suites, 55 tests. Jest reported a worker forced to exit after tests, indicating teardown/open-handle cleanup debt.
- `pnpm --filter @bulk-ads/api lint`: failed because the repository script invokes ESLint 9 without an `eslint.config.js/mjs/cjs` flat config. The existing `--fix` flag also modified files outside this audit; those pre-existing/working-tree changes were preserved.
- `pnpm --filter @bulk-ads/api db:validate`: failed because PostgreSQL was not reachable on localhost:5432.
- No real Meta API call, campaign launch, ad-set activation, or ad spend was performed.

## Files changed by this audit

- `.gitignore`
- `apps/api/src/modules/admin/admin.controller.ts`
- `apps/api/src/modules/campaigns/campaigns.controller.ts`
- `docs/MBA-001-SECURITY-AUDIT.md`

## Blockers

- Git ref creation is denied by the managed workspace, so a separate branch and pull request could not be created from this checkout.
- PostgreSQL was unavailable, preventing migration/data validation.
- No PR URL is available until a writable Git checkout/remote workflow is provided.
