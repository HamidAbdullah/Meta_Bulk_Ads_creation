# MBA-003D — Final Authentication QA

Status: **Blocked pending one owner-controlled live consent attempt**

Branch: `feature/mba-003b-live-auth`

Baseline: `5de8a7d`

## Current result

The application is running through an isolated ngrok tunnel with local PostgreSQL and Redis. The API is configured with `MOCK_META=false` for this live test, so Meta identity/token validation is real and no ad publishing is performed.

Public test URL (temporary): `https://65b7-182-185-81-140.ngrok-free.app/login`

Health evidence:

- Frontend `/login`: HTTP 200.
- API `/api/v1/health`: `status: ok`, database `postgresql`.
- API diagnostics: Firebase configured, Meta App ID present, database reachable, operator role seeded, `mockMeta: false`.

Real Facebook login and dashboard access are **not yet accepted**. The owner must complete the Meta/Firebase dashboard configuration and consent with an approved Facebook test account.

## Exact failure analysis

### Previous 404

The reported `/login` 404 came from a stale Node process occupying port 3000. The current branch server returns HTTP 200 for `/login`; the API proxy and health route also return HTTP 200. The 404 was not an OAuth callback failure.

### Popup-closed error

The browser reported:

```text
auth/popup-closed-by-user
hostname: 65b7-182-185-81-140.ngrok-free.app
effectiveScopes: Array(7)
```

Firebase exposes this generic code when the provider popup closes without completing. The runtime evidence showed that the app was requesting seven business permissions during the initial identity login while `NEXT_PUBLIC_FACEBOOK_LOGIN_CONFIG_ID` was absent. Meta can close that popup when the app/permission/configuration combination is not eligible; Firebase does not preserve the provider error in this code path.

### Webpack runtime error

The reported `__webpack_modules__[moduleId] is not a function` error was reproduced in the Next.js development server after a production build had left stale `.next` artifacts. Removing only the generated `apps/web/.next` cache and restarting the dev server resolved it; a fresh `/login` request now returns HTTP 200.

## Fixes implemented

- Initial Facebook authentication now requests the supported identity scope only: `public_profile`.
- The unsupported `email` scope was removed after Meta returned `Invalid Scopes: email`.
- Business permissions are no longer requested silently during sign-in.
- Business authorization remains available as a separate reconnect/asset flow; that flow can use the Login for Business `config_id` or explicit business scopes.
- API diagnostics now report identity scopes separately from future marketing scopes.
- Isolated live QA runtime changed from `MOCK_META=true` to `MOCK_META=false` without changing production configuration or databases.
- Existing tenant isolation, Firebase ID-token verification, Graph `/me` identity matching, encrypted token storage and JWT session issuance remain in place.

## Final architecture

1. Firebase Facebook provider authenticates the Facebook identity.
2. The backend verifies the Firebase ID token and matches the Facebook identity against Graph `/me`.
3. The backend creates or reuses the Facebook identity and default workspace without email-only account merging.
4. The backend encrypts the customer token and issues an application session.
5. Business asset authorization is a separate post-login action and is not required to reach the dashboard.
6. Asset discovery and Marketing API operations remain tenant-scoped and require the customer’s own authorization.

## Owner actions still required

1. Meta App **2086083962035532** shows the ngrok host in App Domains. Confirm it is saved:

   `65b7-182-185-81-140.ngrok-free.app`

2. In Firebase Authentication → Settings → Authorized domains, add the same host.

3. In Meta Facebook Login for Business settings, add this currently missing Valid OAuth Redirect URI and save it:

   `https://meta-bulkads.firebaseapp.com/__/auth/handler`

4. Ensure the owner’s Facebook account is an App Role or approved test user while the Meta app is in development mode.

5. Open the public URL, click Continue with Facebook, complete consent, and confirm the dashboard loads.

6. Configuration `3840494879452373` exists and is loaded in the ignored local environment files. It is used only for the later business-asset authorization flow.
7. Open Firebase with the Google account that owns project `meta-bulkads`; the currently active account cannot view the project or its Facebook provider settings.

The Meta App Secret must not be sent in chat. The secret previously exposed in an owner screenshot must be rotated and replaced in Firebase before production use.

## Validation commands

| Command | Result |
|---|---|
| `pnpm build` | Passed; landing, API and web builds completed |
| `pnpm lint` | Passed; API, web, shared and landing lint completed |
| `pnpm test` | Passed; 15 suites, 73 tests |
| `pnpm db:validate` | Passed; 11 migrations, 40 tables, 121 indexes |
| `curl https://<tunnel>/api/v1/health` | Passed; PostgreSQL healthy |
| `curl https://<tunnel>/api/v1/auth/facebook/debug` | Passed; `mockMeta: false`, identity scopes reported |

No real ads were created or published, and no production database was modified.

## Security findings

- No credentials are included in this report or tracked in the repository.
- Local `.env` and `apps/web/.env.local` remain ignored; secret rotation and Git history cleanup remain owner actions.
- The initial seven-scope login behavior was a security/product boundary issue because identity authentication and business authorization were coupled. It is now separated in code.
- Live token validation is not accepted until the owner completes a real consent flow and the backend logs a successful Graph identity match.

## Remaining blockers

- Real Facebook consent has not yet completed successfully.
- Dashboard access, returning login, logout, token revocation and isolated account deletion remain unverified live acceptance steps.
- The ngrok hostname is temporary and must be replaced with a stable HTTPS domain before production.
- GitHub integration cannot create the PR automatically (HTTP 403). Manual PR URL: [Create PR](https://github.com/HamidAbdullah/Meta_Bulk_Ads_creation/compare/main...feature/mba-003b-live-auth?expand=1).

## Commit and PR status

This report is prepared for the stabilization fix on `feature/mba-003b-live-auth`. Verified fix commit: `715e19f`. No merge into `main` is authorized before live acceptance.

## MBA-004 readiness

**Not ready.** Begin the Meta asset integration phase only after a real Facebook user reaches the dashboard and the owner-controlled callback, logout, revocation and tenant-isolation checks are accepted.
