# Facebook Login via ngrok (HTTPS)

Facebook blocks login from **`http://localhost:3000`**. Running ngrok only helps if you **open the app using the ngrok HTTPS URL**, not localhost.

## 1. Start tunnels

Terminal 1 — app:

```bash
pnpm dev
```

Terminal 2 — ngrok:

```bash
npx ngrok http 3000
```

Copy the **HTTPS** URL from the ngrok terminal (line `Forwarding`) or open http://127.0.0.1:4040

**Important:** On the free plan the URL **changes every time you restart ngrok**.  
`ERR_NGROK_3200 … is offline` means you are using an **old** URL — update `.env` with the new host.

Current example: `https://e9e0-154-80-52-199.ngrok-free.app`

## 2. Open the app on HTTPS

In the browser, go to:

```
https://YOUR-SUBDOMAIN.ngrok-free.app/login
```

Do **not** use `http://localhost:3000` for Facebook login.

## 2b. “You are about to visit … ngrok-free.app” (Visit Site page)

**This is not an error.** On the **free** ngrok plan, every new browser must see a safety page first.

1. Read the message (it shows your public IP — normal for free ngrok).
2. Click **Visit Site** (blue button).
3. Your app loads (`/login`, dashboard, etc.).

After one click, ngrok sets a cookie and you usually won’t see it again for **7 days** on that URL.

| If you don’t click Visit Site | The app never loads — it looks “stuck” |
|------------------------------|----------------------------------------|

**Ways to avoid the interstitial**

| Option | How |
|--------|-----|
| Click once | **Visit Site** (free, easiest) |
| Paid ngrok | Removes the page entirely |
| Localhost only | Use `http://localhost:3000` for UI (Facebook login still needs HTTPS/ngrok) |
| Dev header | API/tools: `ngrok-skip-browser-warning: 1` (does not apply to typing URL in the address bar) |

Your URL also **changes** when ngrok restarts (e.g. `1d1d-154-80-52-199.ngrok-free.app`). Run:

```bash
bash scripts/print-ngrok-url.sh
```

and update `.env` + Meta/Firebase domains each time.

## 3. Update `.env` (root)

Replace `YOUR-NGROK-HOST` with your hostname only (no `https://`):

```env
FRONTEND_URL=https://YOUR-NGROK-HOST.ngrok-free.app
CORS_ORIGIN=https://YOUR-NGROK-HOST.ngrok-free.app,http://localhost:3000
WEB_URL=https://YOUR-NGROK-HOST.ngrok-free.app
```

Restart `pnpm dev` after changing `.env`.

API calls from the ngrok site use `/api/v1` on the same origin (Next.js proxy → port 4000).

## 4. Firebase Console

Authentication → Settings → **Authorized domains** → Add:

```
YOUR-NGROK-HOST.ngrok-free.app
```

Authentication → Facebook → App ID **`1474511987202085`** (same as `META_APP_ID` in `.env`).

## 5. Meta Developer Console (app “Snapcart”)

**Settings → Basic**

| Field | Value |
|-------|--------|
| App domains | `YOUR-NGROK-HOST.ngrok-free.app`, `localhost`, `meta-bulkads.firebaseapp.com` |
| Site URL | `https://YOUR-NGROK-HOST.ngrok-free.app` |

**Facebook Login → Settings**

| Field | Value |
|-------|--------|
| Web OAuth login | Yes |
| Valid OAuth Redirect URIs | `https://meta-bulkads.firebaseapp.com/__/auth/handler` |

**Enforce HTTPS** can stay **Yes** when using ngrok (your site is HTTPS).

Save → wait 2 minutes → retry login on the **ngrok** URL.

## 6. Why it still failed before

| Mistake | Result |
|---------|--------|
| ngrok running but browser on `http://localhost:3000` | Facebook still sees HTTP → “secure connection” error |
| Firebase App ID ≠ `.env` `META_APP_ID` | Wrong app / Snapcart settings |
| Meta Site URL still `http://localhost:3000` | Meta rejects non-HTTPS site |

## 7. Diagnostics

```bash
curl http://localhost:4000/api/v1/auth/facebook/debug
```

Check `facebookAppId` and `warnings`.
