# Connect Real Meta Account

Authentication uses **Firebase Auth** with the **Facebook** provider. The app receives a Facebook access token, verifies it with the Meta Graph API, and stores it for Marketing API calls.

---

## 1. Firebase setup

1. [Firebase Console](https://console.firebase.google.com/) → project **meta-bulkads**
2. **Authentication** → Sign-in method → Enable **Facebook** (App ID + Secret from Meta)
3. Copy web config into root `.env` and `apps/web/.env.local` (`NEXT_PUBLIC_FIREBASE_*`)
4. **Authentication** → **Settings** → **Authorized domains** — must include:
   - `localhost`
   - `127.0.0.1`
   - Your production domain (e.g. `app.yourdomain.com`)

```env
FIREBASE_PROJECT_ID=meta-bulkads
NEXT_PUBLIC_FIREBASE_PROJECT_ID=meta-bulkads
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=meta-bulkads.firebaseapp.com
```

---

## 2. Meta app (Facebook Login + Marketing API)

Use the **same** App ID/secret in Firebase, `.env` (`META_APP_ID` / `META_APP_SECRET`), and Firebase Facebook provider.

### Facebook Login → Settings (required)

| Setting | Value |
|--------|--------|
| Client OAuth login | **Yes** |
| Web OAuth login | **Yes** |
| Login with JavaScript SDK | **Yes** |
| Valid OAuth Redirect URIs | `https://meta-bulkads.firebaseapp.com/__/auth/handler` |
| Allowed Domains for JS SDK | `meta-bulkads.firebaseapp.com`, `localhost` |

### Settings → Basic

| Field | Local dev | Production |
|-------|-----------|------------|
| App domains | `localhost`, `meta-bulkads.firebaseapp.com` | `yourdomain.com`, `app.yourdomain.com`, `api.yourdomain.com` |
| Site URL | `http://localhost:3000` | `https://app.yourdomain.com` |

Save and wait 1–2 minutes after changes.

### Fix: “This app isn’t available / needs at least one supported permission”

Your Meta app uses **Facebook Login for Business**. `public_profile` alone is not enough.

**Option A — Configuration ID (recommended)**

1. Meta Developer Console → **Facebook Login for Business** → **Configurations**
2. **Add configuration** → include permissions: `pages_show_list`, `ads_read`, `business_management` (and `email` in the config UI if offered)
3. Copy **Configuration ID** → add to `.env` and `apps/web/.env.local`:

```env
NEXT_PUBLIC_FACEBOOK_LOGIN_CONFIG_ID=your_config_id_here
```

4. Restart `pnpm dev` and try Facebook login again on **HTTPS** (ngrok).

**Option B — Scopes in code (default if no config_id)**

The app requests: `pages_show_list`, `business_management`, `ads_read` (no `email` in OAuth string).

**Option C — Skip Facebook popup**

Meta connection → **Save App ID/Secret** → **Connect with access token** (Graph API Explorer).

### Fix: “Invalid Scopes: email”

Do not add `email` to OAuth `scope` — use Facebook Login for Business **Configuration** if you need email.

- Do **not** add `email`, `instagram_basic`, or Marketing scopes to Firebase popup until App Review approves them.
- Restart `pnpm dev` after code/env changes.
- Browser console: `[Facebook Auth] Effective OAuth scopes: ['public_profile']`

### Marketing scopes (later)

After basic login works, request `META_FACEBOOK_LOGIN_SCOPES` from shared constants via a separate re-auth flow (App Review required).

---

## 3. OAuth diagnostics

**API:** `GET http://localhost:4000/api/v1/auth/facebook/debug`

Returns `firebaseConfigured`, `callbackUrl`, `requestedScopes`, `authorizedDomains`, `oauthReady`, `issues`, etc.

**Browser:** open `/login` in development — console logs server debug + preflight before Facebook popup.

---

## 4. Sign in flow

1. `http://localhost:3000/login` → **Continue with Facebook**
2. Approve permissions (public profile)
3. Frontend → `POST /api/v1/auth/facebook` with access token
4. Redirect to **Dashboard**

---

## 5. Manual access token (other Meta accounts)

On **Meta connection** in the app:

1. [Graph API Explorer](https://developers.facebook.com/tools/explorer/) → your app → **Get User Access Token**
2. Permissions: `ads_read` or `ads_management`, `pages_show_list`
3. Paste token → **Connect token**
4. Optional **Ad account ID** to import one account only

Multiple tokens can be stored; use **Use this connection** to switch between Facebook users.

API: `POST /api/v1/meta/connect-token` · `GET /api/v1/meta/facebook-accounts`

---

## Troubleshooting

### Facebook login with ngrok (recommended for local HTTPS)

See **[docs/NGROK_FACEBOOK_LOGIN.md](./NGROK_FACEBOOK_LOGIN.md)** — you must open **`https://….ngrok-free.app/login`**, not `http://localhost:3000`.

### “Snapcart isn’t using a secure connection”

This message is from **your Meta app’s display name** (e.g. app still named “Snapcart”), not from Bulk Ads code. Adding `META_APP_ID` to `.env` is not enough unless **Firebase** and **Meta** both use that same app.

**Checklist:**

1. **Same App ID everywhere**
   - `.env` → `META_APP_ID=1474511987202085` (your new app)
   - [Firebase Console](https://console.firebase.google.com/) → Authentication → Facebook → **same** App ID + App Secret
   - If Firebase still has an old app ID, Facebook login will fail or show the wrong app name.

2. **Rename the Meta app (optional)**  
   Meta → Settings → Basic → **Display name** → e.g. “Bulk Ads” (saves only; does not change App ID).

3. **HTTPS / Enforce HTTPS (most common fix for “secure connection”)**
   - Meta → **Facebook Login** → **Settings**
   - Set **Enforce HTTPS** to **No** while developing on `http://localhost:3000`
   - Keep redirect URI as **HTTPS**: `https://meta-bulkads.firebaseapp.com/__/auth/handler`
   - Settings → Basic → **Site URL**: `http://localhost:3000` (OK in **Development** mode)

4. **App Domains** (Settings → Basic): `localhost`, `meta-bulkads.firebaseapp.com`

5. **Restart** `pnpm dev` after changing `.env` or Firebase.

6. Run diagnostics: `GET http://localhost:4000/api/v1/auth/facebook/debug` and read `warnings`.

**Production:** Site URL and app must use **HTTPS** (`https://app.yourdomain.com`). Enforce HTTPS should be **Yes**.

| Issue | Fix |
|-------|-----|
| **Secure connection / Snapcart** | § above — Firebase App ID = `.env`, Enforce HTTPS **No** for local HTTP |
| **Invalid Scopes: email** | Console shows `public_profile` only; hard refresh |
| **Can't load URL / domain** | App Domains + redirect URI (§2) |
| **Popup blocked** | Allow popups for localhost |
| Firebase not configured | `apps/web/.env.local` + restart dev |

---

## Security

- Never commit secrets
- Facebook tokens encrypted at rest
- API uses JWT after Graph token verification
