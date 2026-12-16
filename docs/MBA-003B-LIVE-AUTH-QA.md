# MBA-003B Live Facebook Authentication QA

Date: 2026-12-16
Branch: `feature/mba-003b-live-auth`

## Status

The repository is prepared for owner-supplied Facebook Login for Business and Firebase credentials. Facebook remains the only user-facing authentication method. Live Facebook login is not claimed as successful because the owner configuration ID and Firebase project values have not been verified in this session.

## Environment files

Ignored local files prepared:

- `.env` — canonical API, worker, Meta, Firebase, database, Redis, session, and storage configuration.
- `apps/web/.env.local` — frontend Firebase and public application configuration. Existing owner-entered Firebase values were preserved.
- `landingwebsite/.env.local` — landing-site URLs and optional analytics configuration.

Tracked template updated:

- `.env.example` — sanitized variable list, safe local defaults, and the non-secret Meta App ID.

The API loads the root `.env` first and supports `apps/api/.env` as a local override. No `apps/api/.env` is required for this setup, avoiding duplicate configuration. All real environment files are ignored by Git.

## Owner fields to complete

Fill these fields in `.env` and keep the same public Firebase values in `apps/web/.env.local` when the frontend file is used directly:

- `META_APP_SECRET` — Meta Developer Dashboard → App settings → Basic → App Secret.
- `NEXT_PUBLIC_FACEBOOK_LOGIN_CONFIG_ID` — Meta Developer Dashboard → Facebook Login for Business → Configuration ID.
- `NEXT_PUBLIC_FIREBASE_API_KEY` — Firebase project settings → Web app configuration. The API needs this value to verify Firebase ID tokens through Identity Toolkit.
- `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN`
- `NEXT_PUBLIC_FIREBASE_PROJECT_ID` and `FIREBASE_PROJECT_ID`
- `NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET`
- `NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID`
- `NEXT_PUBLIC_FIREBASE_APP_ID`
- `NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID` — optional analytics only.

The known non-secret `META_APP_ID` is already set to the owner-provided app identifier. `META_SYSTEM_USER_ACCESS_TOKEN` is optional for isolated development diagnostics and remains empty with `META_ALLOW_SYSTEM_TOKEN=false`; customer authentication must never use it. Customer Meta tokens are supplied per user through the authenticated asset-connection flow and encrypted at rest.

## Credentials that must never reach the frontend

`META_APP_SECRET`, `META_SYSTEM_USER_ACCESS_TOKEN`, `JWT_SECRET`, `TOKEN_ENCRYPTION_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `POLAR_ACCESS_TOKEN`, `POLAR_WEBHOOK_SECRET`, and storage secret keys must remain server-side or in a secret manager. Firebase web configuration values and the Meta App ID are public configuration, not substitutes for server credentials.

The API currently verifies Firebase identities through Identity Toolkit using `NEXT_PUBLIC_FIREBASE_API_KEY`; no Firebase service-account private key or client-email variable is consumed by the current implementation.

## Authentication architecture

1. The web app calls Firebase `signInWithPopup` with `FacebookAuthProvider`.
2. When `NEXT_PUBLIC_FACEBOOK_LOGIN_CONFIG_ID` is present, the provider sends it as the Login for Business `config_id`; otherwise the documented fallback scopes are requested.
3. The web app sends the Firebase ID token, Firebase UID, Facebook ID, and Facebook access token to `POST /api/v1/auth/facebook`.
4. The API verifies the Firebase identity is linked to `facebook.com`, validates the Facebook token against Graph `/me`, and checks the returned Facebook ID.
5. The API provisions or reuses the Facebook identity without email-only account merging, creates the tenant context, encrypts the Meta token, and issues application access/refresh tokens.
6. Logout clears Firebase, the Next session cookie, and local application state. Refresh-token reuse is rejected after account deletion.

## Account and Meta data deletion

Implemented endpoints:

- `DELETE /api/v1/auth/account` — authenticated self-service deletion. Revokes refresh tokens, deactivates Meta accounts, removes Facebook provider records, anonymizes personal identity fields, and marks the user inactive. Shared workspace records remain when required by other organization members.
- `POST /api/v1/auth/facebook/data-deletion` — public Meta `signed_request` callback. It verifies the HMAC-SHA256 signature using `META_APP_SECRET`, performs the same deletion workflow when the Facebook ID is known, and returns Meta's confirmation URL/code response.

The landing-site `/data-deletion` page and authenticated Settings → Profile flow describe the behavior. Legal text remains subject to owner/legal approval before publication.

## Meta and Firebase dashboard settings

Development:

- Meta App Domains: `localhost` and the actual HTTPS tunnel hostname used for testing.
- Website URL: `http://localhost:3000` for local development.
- Firebase authorized domains: `localhost`, `127.0.0.1`, and `meta-bulkads.firebaseapp.com`.
- Firebase Authentication provider: enable Facebook and enter the Meta App ID and App Secret.
- Firebase handler redirect URI: `https://meta-bulkads.firebaseapp.com/__/auth/handler`.

Production:

- Add the exact production frontend hostname to Meta App Domains and Firebase authorized domains.
- Set the exact production website URL and HTTPS-only callback configuration.
- Configure Meta data deletion/deauthorization callback to `https://<public-api-host>/api/v1/auth/facebook/data-deletion`.
- Set the Privacy Policy URL, Terms of Service URL, and data-deletion URL to the approved public landing-site pages.

Do not use a guessed tunnel hostname in production. The owner must enter the actual deployed domains and configuration ID.

## Files changed

- `apps/api/src/modules/auth/auth.controller.ts`
- `apps/api/src/modules/auth/auth.service.ts`
- `apps/api/src/modules/auth/auth.controller.spec.ts`
- `apps/api/src/modules/auth/facebook-auth.service.ts`
- `apps/api/src/modules/auth/facebook-auth.service.spec.ts`
- `apps/web/src/components/adpilot/settings-adpilot-panels.tsx`
- `landingwebsite/src/app/data-deletion/page.tsx`
- `landingwebsite/src/app/privacy-policy/page.tsx`
- `.env.example`
- Local ignored environment files listed above

## Validation

- `pnpm --filter @bulk-ads/api lint` — passed after the deletion implementation.
- `pnpm build` — passed on this branch; Next.js emitted only the existing plugin/static-runtime warnings.
- `pnpm lint` — passed across API, web, shared, and landing packages with `--max-warnings=0`.
- `pnpm test` — passed: 15 suites, 73 tests. The run still reports the existing AWS SDK v2 deprecation warning and one worker forced-exit/open-handle warning.
- `pnpm db:validate` — blocked: the root `.env` was loaded and `DATABASE_URL` was confirmed configured, but no PostgreSQL server was reachable at `localhost:5432`. No production database was touched.
- Live Facebook login — not verified; owner Firebase/Meta settings and an approved test user are required.
- No Meta ad publishing or spend was attempted.

## Remaining blockers and owner actions

1. Enter and verify the owner fields above without committing environment files.
2. Enable Facebook Login for Business in Firebase and attach the Meta configuration ID.
3. Add the exact authorized domains, OAuth callback, privacy, terms, and data deletion URLs in Meta/Firebase.
4. Start isolated PostgreSQL and Redis services, run migrations, seed, and execute the full validation commands.
5. Test first-time login, returning login, consent cancellation, expired/revoked access, logout, account deletion, protected routes, and cross-tenant access with a Meta-approved test user.
6. Review and approve the legal drafts and deletion-retention language.
7. Rotate any credentials previously present in repository history and perform owner-approved Git history cleanup.

## Owner configuration checklist

Not verified live in this session: 0/10 complete.

- [ ] Meta Developer App created and accessible to the owner.
- [ ] Facebook App ID confirmed in the Meta dashboard (the supplied non-secret ID is present in local templates).
- [ ] Facebook App Secret configured only in a server-side secret store/local ignored environment.
- [ ] Firebase project and web application configuration confirmed.
- [ ] Facebook authentication provider enabled in Firebase with the Meta App credentials.
- [ ] Development and production domains configured exactly.
- [ ] OAuth redirect URLs configured and tested for each environment.
- [ ] Privacy Policy URL approved and configured.
- [ ] Terms of Service URL approved and configured.
- [ ] User data deletion/deauthorization mechanism configured and tested.

Branch: `feature/mba-003b-live-auth`.
PR URL: not created; the available GitHub integration previously returned HTTP 403 for PR creation.

## Production readiness

Not production-ready. Code-level Facebook-only enforcement, signed callback verification, account deletion, build/lint/test gates, and tenant-security tests are implemented. Live authentication, owner dashboard configuration, database/Redis runtime validation, credential rotation, history cleanup, and legal approval remain outstanding.
