# Connect Real Meta Account (Testing)

Meta does **not** use a single "API key". You need either:

1. **Access Token** (fastest for testing) — paste a User token from Graph API Explorer  
2. **OAuth App** — App ID + App Secret + login flow (production-style)

---

## Option A: Access Token (recommended for testing)

### 1. Get a token from Meta

1. Open [Meta Graph API Explorer](https://developers.facebook.com/tools/explorer/)
2. Select your **Meta App** (or create one at [developers.facebook.com](https://developers.facebook.com/))
3. Click **Generate Access Token**
4. Grant permissions:
   - `ads_management`
   - `ads_read`
   - `business_management`
5. Copy the token (starts with `EAA...`)
6. Optional: click **i** next to the token → **Open in Access Token Tool** → extend to **long-lived** (60 days)

### 2. Configure API `.env`

Edit `apps/api/.env`:

```env
LOCAL_DEV=true
MOCK_META=false          # ← use real Meta API

META_PAGE_ID=YOUR_PAGE_ID   # Facebook Page ID used for ad creatives
# META_APP_ID not required for token-only connect
```

Find **Page ID**: Meta Business Suite → Settings → Your Page, or Graph API: `me/accounts`

### 3. Connect in the app

1. Restart API: from project root `pnpm dev`
2. Go to **Meta** → **Connect with Access Token**
3. Paste token → **Connect**
4. Click **Sync Campaigns** on your ad account
5. In **New Upload**, pick account → campaign → ad set (sync ad sets from API or use sync endpoint)

---

## Option B: OAuth (App ID + Secret)

### 1. Create Meta App

1. [developers.facebook.com](https://developers.facebook.com/) → Create App → type **Business**
2. Add product **Marketing API**
3. Note **App ID** and **App Secret** (Settings → Basic)

### 2. OAuth redirect URL

Facebook Login → Settings → Valid OAuth Redirect URIs:

```
http://localhost:4000/api/v1/meta/callback
```

### 3. `.env`

```env
MOCK_META=false
META_APP_ID=your_app_id
META_APP_SECRET=your_app_secret
META_REDIRECT_URI=http://localhost:4000/api/v1/meta/callback
META_PAGE_ID=your_facebook_page_id
```

### 4. Connect

**Meta** → **Connect with Meta (OAuth)** → approve permissions in Facebook.

---

## Troubleshooting

| Issue | Fix |
|-------|-----|
| Still using demo account | Set `MOCK_META=false`, restart API |
| No ad accounts | Token needs `ads_management`; user must have access to ad account |
| Creative creation fails | Set correct `META_PAGE_ID` |
| Token expired | Generate new token or use long-lived token |
| OAuth redirect error | Redirect URI must match exactly in Meta app settings |

---

## Security

- Never commit tokens or `META_APP_SECRET` to git  
- Use `.env` only (already in `.gitignore`)  
- Rotate tokens if exposed  
