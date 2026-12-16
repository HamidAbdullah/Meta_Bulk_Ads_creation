# MBA-003C Live Facebook OAuth Acceptance QA

Date: 2026-12-16  
Branch: `feature/mba-003b-live-auth`  
Baseline: `ab2c3e7` (MBA-003B)

## Acceptance status

Infrastructure and code-level QA passed. Live Facebook account acceptance is **blocked** pending owner dashboard correction and a real test-user consent flow. No successful live login is claimed.

## Live OAuth evidence

Test URL: `http://127.0.0.1:3000/login`.

Observed behavior:

1. The local login page loaded successfully and the Facebook button opened a real Facebook OAuth popup.
2. Firebase used `https://meta-bulkads.firebaseapp.com/__/auth/handler` as the OAuth handler and `http://127.0.0.1:3000/login` as the local return context.
3. The Firebase handler URL contained `customParameters={"auth_type":"rerequest"}` and no `config_id`.
4. Meta therefore received seven direct scopes: `pages_show_list`, `ads_read`, `ads_management`, `pages_read_engagement`, `read_insights`, `business_management`, and `pages_manage_ads`.
5. Meta opened OAuth for a different App ID than the owner-provided app ID `2086083962035532`. This proves the Firebase Authentication Facebook provider is still configured with the old Meta app. The popup reached the Facebook login screen; it did not automatically close before owner consent.
6. Browser console evidence showed the application OAuth preflight log and no application JavaScript error before the popup. No Cross-Origin-Opener-Policy or redirect failure was observed in this attempt.

The reported `auth/popup-closed-by-user` is therefore a terminal Firebase symptom, not the root cause. It can result from manually closing/cancelling the popup or from Meta rejecting/closing the mismatched provider flow. The current evidence identifies the provider App ID mismatch and missing `config_id` as the configuration blockers.

## Scope and flow audit

The seven direct scopes are intentionally defined in `packages/shared/src/meta-auth-errors.ts`:

- `pages_show_list` — discover Pages available to the user.
- `ads_read` — read Marketing API account/campaign data.
- `ads_management` — create/manage ads after explicit user consent.
- `pages_read_engagement` — Page engagement and Page/Instagram linkage support.
- `read_insights` — read Page/ads insights.
- `business_management` — discover Business Manager assets and relationships.
- `pages_manage_ads` — Page-side ad management support.

Basic Facebook identity authentication and business-asset authorization remain separate in the UI: login provisions the user first; Meta asset connection/sync and account selection happen afterward. With a valid Login for Business configuration ID, the frontend sends `config_id` instead of this direct-scope fallback.

## Environment and security validation

- Tracked environment filenames contain only `.env.example`; `.env`, `apps/web/.env.local`, and `landingwebsite/.env.local` are ignored.
- Public Firebase values match between root `.env` and `apps/web/.env.local` without printing their values.
- Root `FIREBASE_PROJECT_ID` was corrected from a Firebase Web App ID format to the project ID used by the public Firebase configuration.
- The API diagnostic now reports the configured non-secret Meta App ID, project callback, Meta-secret presence only, and `config_id` presence without returning secret values.
- The incorrect hardcoded old Meta App ID in the frontend error hint was removed.
- No access token, App Secret, Firebase API key, or other secret was added to tracked files or QA output.
- `MOCK_META=true`, `LOCAL_DEV=true`, and `META_ALLOW_SYSTEM_TOKEN=false` remain active for local QA. No real Meta ad publishing or spend was attempted.

## Local database, Redis, and worker validation

Docker/Colima could not be used: Docker was unavailable and Colima stalled downloading its VM image. Native PostgreSQL and Redis binaries were available, so an isolated disposable environment was started under `/private/tmp/mba-003c.9UcFHv`.

- PostgreSQL: local disposable cluster on port `55432`; `pg_isready` accepted connections.
- Redis: local disposable instance on port `6379`; `redis-cli ping` returned `PONG`.
- Prisma deploy: all 11 migrations applied successfully.
- Seed: completed successfully.
- `pnpm db:validate`: passed — PostgreSQL 16.14, 11 migrations, 40 tables, 121 indexes.
- BullMQ: disposable queue/worker round-trip completed successfully and the test queue was removed afterward.
- API health: `GET http://127.0.0.1:4000/api/v1/health` returned `{"status":"ok","database":"postgresql"}`.
- Web proxy health: `GET http://127.0.0.1:3000/api/v1/health` returned the same healthy response.

The repository's local mode intentionally sets `SYNC_QUEUE=true`, so normal local application requests use the synchronous queue path. The independent BullMQ check verified Redis worker transport without creating any advertising job.

## Test commands and results

- `pnpm build` — passed after the final QA fixes; landing, API, shared, and web builds completed successfully.
- `pnpm --filter @bulk-ads/api build` — passed after the final API fixes.
- `pnpm lint` — passed after the final code changes across API, web, shared, and landing packages.
- `pnpm --filter @bulk-ads/api test -- --detectOpenHandles --runInBand` — passed: 15 suites, 73 tests, no open-handle report and no forced worker exit.
- `pnpm test` — passed: 15 suites, 73 tests. The API test script now uses deterministic `jest --runInBand`; no forced worker-exit warning was emitted.
- `pnpm db:validate` — passed against the disposable local PostgreSQL cluster.

The AWS SDK for JavaScript v2 deprecation warning remains. It is dependency technical debt, not an authentication failure; migration to AWS SDK v3 should be tracked separately.

## Files changed in MBA-003C

- `apps/api/package.json`
- `apps/api/src/modules/auth/auth.controller.spec.ts`
- `apps/api/src/modules/auth/auth.controller.ts`
- `apps/api/src/modules/auth/facebook-auth.service.ts`
- `apps/api/src/modules/auth/facebook-oauth-debug.types.ts`
- `apps/web/src/lib/firebase/facebook-auth-errors.ts`
- `docs/MBA-003C-ACCEPTANCE-QA.md`
- Ignored local environment files only: `.env` and `apps/web/.env.local`

## Account deletion and deauthorization

Implemented and route-checked:

- `DELETE /api/v1/auth/account` — authenticated self-service deletion.
- `POST /api/v1/auth/facebook/data-deletion` — verified Meta signed data-deletion callback.
- `POST /api/v1/auth/facebook/deauthorize` — separate signed deauthorization callback route, using the same signature verification and revocation/anonymization workflow with a distinct audit source.

The implementation revokes refresh tokens, deactivates Meta accounts, removes Facebook provider rows, anonymizes personal identity data, and retains shared workspace records needed by other organization members. Isolated live-account deletion and Meta callback delivery remain unverified until the owner completes a real test-user flow. No real account was deleted in this QA session.

## Updated owner checklist

Live verification: **2/10 provisionally evidenced; 8/10 pending owner/dashboard confirmation**.

- [x] Meta App ID available and present in local configuration.
- [x] Firebase project public configuration loaded by the frontend and API.
- [ ] Meta Developer App ownership/access confirmed in the owner dashboard.
- [ ] Firebase Facebook provider App ID replaced with `2086083962035532`.
- [ ] Firebase Facebook provider App Secret replaced with the matching Meta App Secret; do not send it in chat or commit it.
- [ ] Facebook Login for Business configuration created/selected and its `config_id` entered in both ignored local environment files.
- [ ] `127.0.0.1` and `localhost` confirmed in Firebase Authorized domains.
- [ ] Meta App Domains, redirect URI, and development-mode test-user access confirmed.
- [ ] Privacy Policy and Terms URLs legally approved and configured.
- [ ] Data deletion and deauthorization callbacks separately configured and tested with an isolated test account.

## Exact owner actions required

1. Open [Firebase Authentication](https://console.firebase.google.com/project/meta-bulkads/authentication/providers), select Facebook, and replace the provider App ID with `2086083962035532`. Replace the provider App Secret with the matching secret from Meta Developer Dashboard → App settings → Basic. Keep the secret in Firebase/ignored local configuration only.
2. In [Firebase Authorized domains](https://console.firebase.google.com/project/meta-bulkads/authentication/settings), add `127.0.0.1` and `localhost` if absent.
3. In [Meta App Dashboard](https://developers.facebook.com/apps/), open the owner app, confirm Development mode, add the owner/test Facebook account under Roles → Test Users or Developers, and confirm the app domain/redirect settings. The Firebase redirect is `https://meta-bulkads.firebaseapp.com/__/auth/handler`.
4. In Meta → Facebook Login for Business → Configurations, create or select the approved configuration with the required business permissions and copy its configuration ID. Put that value in `NEXT_PUBLIC_FACEBOOK_LOGIN_CONFIG_ID` in both ignored `.env` and `apps/web/.env.local`. Never commit it with secrets; the configuration ID itself is not a secret.
5. Restart the web server after the configuration ID is entered. Click Continue with Facebook from `http://127.0.0.1:3000/login`, complete consent with the approved test user, and leave the popup open until the redirect completes. This is the only owner action requiring Facebook credentials/consent.
6. Report whether the redirect returns to the app and whether the account reaches the dashboard. Do not paste credentials, access tokens, or App Secrets into chat.

## Remaining blockers

- Live success, returning login, refresh, logout, cancellation, revoked-token behavior, tenant isolation with two real accounts, and isolated account deletion are not yet accepted because the provider points to the wrong Meta app and no approved consent was completed.
- The Login for Business `config_id` is not present locally.
- Meta/Firebase dashboard state cannot be changed by this workspace without owner authorization.
- Docker/Colima remains unavailable; the native disposable services were used instead and must be stopped/removed after QA.
- GitHub integration still returns HTTP 403 for PR creation. No merge was performed; CEO acceptance remains required.

## Production readiness

Not production-ready and not approved for merge. Infrastructure QA is passing locally, but live Facebook provider configuration, owner consent, Meta dashboard callback verification, live security regression tests, legal approval, and PR/CEO review remain outstanding.

Implementation commit SHA: `99f6348`; the report is included in subsequent report-only commits on the same pushed branch.

PR URL: no PR was created because the connected GitHub integration returned HTTP 403 (`Resource not accessible by integration`). The manual PR URL is [Create pull request](https://github.com/HamidAbdullah/Meta_Bulk_Ads_creation/pull/new/feature/mba-003b-live-auth). No merge was performed; CEO acceptance remains required.
