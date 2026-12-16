# Meta Ad Studio — Complete Project Guide
# پروجیکٹ مکمل گائیڈ (Urdu + English)

Yeh document **Meta_Bulk_Ads_creation** monorepo ka poora overview deta hai: architecture, local setup, bulk ads workflow, aur **Facebook Auth through Firebase** ka step-by-step implementation guide (jo project mein pehle se maujood hai — aapko sirf configure karna hai).

---

## Table of Contents

1. [Project Kya Hai?](#1-project-kya-hai)
2. [Monorepo Structure](#2-monorepo-structure)
3. [Services aur Ports](#3-services-aur-ports)
4. [System Architecture](#4-system-architecture)
5. [Database (PostgreSQL + Prisma)](#5-database-postgresql--prisma)
6. [Authentication — Do Tareeqe](#6-authentication--do-tareeqe)
7. [Facebook Auth via Firebase (Full Flow)](#7-facebook-auth-via-firebase-full-flow)
8. [Facebook/Firebase Setup — Step by Step](#8-facebookfirebase-setup--step-by-step)
9. [Bulk Ads Upload Pipeline](#9-bulk-ads-upload-pipeline)
10. [Frontend (apps/web) Pages](#10-frontend-appsweb-pages)
11. [Landing Website](#11-landing-website)
12. [Environment Variables](#12-environment-variables)
13. [Local Development — Kaise Chalayein](#13-local-development--kaise-chalayein)
14. [Production Deployment](#14-production-deployment)
15. [Troubleshooting](#15-troubleshooting)
16. [Important Files Reference](#16-important-files-reference)

---

## 1. Project Kya Hai?

**Meta Ad Studio** (package name: `meta-ads-bulk-upload`) ek enterprise SaaS platform hai jo agencies aur media buyers ke liye banaya gaya hai.

**Main purpose:**
- Structured folders se **hundreds/thousands Meta (Facebook) ads** ek saath create karna
- Multiple Facebook ad accounts manage karna
- Campaigns, ad sets, creatives sync karna Meta se
- Real-time job progress dekhna (WebSocket)

**Creative folder format (har ad ke liye 3 images):**
```
MainFolder/
├── 1080X1080/001.jpg    ← Square feed
├── 1080X1920/001.jpg    ← Story/Reels
└── 1200X628/001.jpg     ← Landscape/link ad
                              → Creative #001
```

---

## 2. Monorepo Structure

```
Meta_Bulk_Ads_creation/
├── apps/
│   ├── api/                 # NestJS backend (@bulk-ads/api)
│   └── web/                 # Next.js SaaS app (@bulk-ads/web)
├── packages/
│   └── shared/              # Shared types, constants, validation
├── landingwebsite/          # Marketing site (@meta-ad-studio/landing)
├── docs/                    # Documentation (yeh file bhi yahan hai)
├── k8s/                     # Kubernetes manifests
├── scripts/                 # Helper scripts (postgres wait, etc.)
├── docker-compose.yml       # Full stack: postgres, redis, api, worker, web
├── .env                     # Root environment (monorepo shared)
├── .env.example             # Template
├── pnpm-workspace.yaml      # Workspace packages
└── package.json             # Root scripts
```

**Tech stack summary:**

| Layer | Technology |
|-------|------------|
| Backend API | NestJS 10, Prisma 6, PostgreSQL |
| Frontend | Next.js 15, React 19, Tailwind, Zustand, React Query |
| Queue (prod) | BullMQ + Redis |
| Queue (local) | In-process sync pipeline (no Redis) |
| Auth | JWT + Firebase Facebook OAuth |
| Meta API | Facebook Graph API (Marketing API) |
| Real-time | Socket.io (job progress) |
| Storage | Local filesystem ya S3-compatible |

---

## 3. Services aur Ports

| Service | Port | URL (local) | Start command |
|---------|------|-------------|---------------|
| **SaaS Web App** | 3000 | http://localhost:3000 | `pnpm dev` ya `pnpm dev:web` |
| **Landing Page** | 3001 | http://localhost:3001 | `pnpm dev:landing` |
| **API** | 4000 | http://localhost:4000/api/v1 | `pnpm dev` ya `pnpm dev:api` |
| **Swagger Docs** | 4000 | http://localhost:4000/api/docs | API ke saath auto |
| **PostgreSQL** | 5432 | localhost:5432 | `pnpm db:up` (Docker) |
| **Redis** | 6379 | localhost:6379 | `pnpm docker:up` (prod mode) |

**Note:** `pnpm dev` sirf **API + Web** start karta hai. Landing alag se `pnpm dev:landing` ya sab `pnpm dev:all` se.

---

## 4. System Architecture

```
┌─────────────┐     REST/WS      ┌─────────────┐     BullMQ      ┌─────────────┐
│  Next.js    │ ◄──────────────► │   NestJS    │ ◄─────────────► │   Workers   │
│  Web :3000  │                  │  API :4000  │                 │  (Queues)   │
└─────────────┘                  └──────┬──────┘                 └─────────────┘
                                        │
                    ┌───────────────────┼───────────────────┐
                    ▼                   ▼                   ▼
              ┌──────────┐       ┌──────────┐       ┌──────────────┐
              │PostgreSQL│       │  Redis   │       │ Meta Graph   │
              │ (Prisma) │       │ (BullMQ) │       │     API      │
              └──────────┘       └──────────┘       └──────────────┘
                    │
                    ▼
              ┌──────────┐
              │ Local/S3 │  ← Uploaded creative images
              │ Storage  │
              └──────────┘
```

### API Modules (NestJS)

| Module | Kaam |
|--------|------|
| `AuthModule` | Facebook/Firebase login, JWT |
| `UsersModule` | User management |
| `OrganizationModule` | Multi-tenant orgs, memberships |
| `MetaModule` | Facebook connect, ad accounts, pages, asset sync |
| `CampaignsModule` | Campaign CRUD |
| `JobsModule` | Upload jobs (create, cancel, retry) |
| `UploadModule` | Folder upload + validation + launch |
| `QueueModule` | Job processing (sync local / BullMQ prod) |
| `WebsocketModule` | Real-time job progress |
| `MetricsModule` | Dashboard stats |
| `AdminModule` | Platform audit logs |
| `HealthModule` | Health checks |

**Global security:** JWT guard (har route protected unless `@Public()`), RBAC permissions guard, rate limiting (Throttler), Helmet, CORS.

---

## 5. Database (PostgreSQL + Prisma)

**Schema location:** `apps/api/prisma/schema.prisma`

### Important Models

| Model | Purpose |
|-------|---------|
| `User` | App users provisioned from verified Facebook identities |
| `Role`, `Permission` | RBAC (SUPER_ADMIN, OPERATOR, etc.) |
| `Organization`, `OrganizationMember` | Multi-tenant workspaces |
| `FacebookAccount` | Encrypted Facebook access tokens |
| `MetaAdAccount`, `FacebookPage`, `InstagramAccount` | Synced Meta assets |
| `UploadJob` | Bulk upload job (status tracking) |
| `CreativeGroup` | One ad = 3 assets (square, story, landscape) |
| `Asset` | Individual image file |
| `MetaCreative`, `MetaAd` | Created on Meta platform |
| `RefreshToken` | JWT refresh token rotation |
| `AuditLog` | Auth/Meta events |

### Database Commands

```bash
pnpm db:up          # Start PostgreSQL (Docker)
pnpm db:deploy      # Apply migrations
pnpm db:migrate     # Dev migrations (interactive)
pnpm db:seed        # Seed roles, permissions, admin user
pnpm db:validate    # Check DB connectivity
```

**Administrator provisioning:**
The seed creates roles and an administrative record with an unreachable random legacy password value. There is no password login endpoint; provision the administrator through the owner-approved Facebook identity process.

**Important:** `DATABASE_URL` aur `DIRECT_DATABASE_URL` **same database** (`bulkads`) point karein. Agar alag hon to migrations ek DB par chalengi aur app doosri use karega.

---

## 6. Authentication — Do Tareeqe

### A) Facebook-only application authentication

Email/password, registration, password reset, and alternate provider endpoints are disabled. Existing user rows are preserved, but only a verified Firebase Facebook identity can create an application session.

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/auth/facebook` | POST | Verify Firebase Facebook identity and issue app tokens |
| `/auth/refresh` | POST | Access token renew |
| `/auth/logout` | POST | Refresh token invalidate |
| `/auth/me` | GET | Current user profile |

**JWT payload:** `sub`, `email`, `roleId`, `roleName`, `orgId`, `orgRole`, `permissions`

### B) Facebook via Firebase (Primary Meta Login)

Yeh flow **pehle se implement** hai. Firebase sirf OAuth broker hai — actual session app ka **JWT** hai.

```
Browser → Firebase Facebook Popup → Facebook access token + Firebase ID token
       → POST /api/v1/auth/facebook → API verifies → App JWT + Meta asset sync
```

Detail next section mein.

---

## 7. Facebook Auth via Firebase (Full Flow)

### Architecture Diagram

```
┌──────────────┐    signInWithPopup     ┌──────────────┐
│  Login Page  │ ─────────────────────► │   Firebase   │
│  (Next.js)   │                        │  Auth SDK    │
└──────┬───────┘                        └──────┬───────┘
       │                                       │
       │  Facebook OAuth popup                 │ Returns:
       │  (via Firebase handler)               │ - Facebook accessToken
       ▼                                       │ - firebaseIdToken
┌──────────────┐                               │ - firebaseUid
│ Meta/Facebook│ ◄─────────────────────────────┘
│  OAuth       │
└──────────────┘
       │
       │  POST /auth/facebook
       ▼
┌──────────────┐   verify Firebase token   ┌─────────────────────┐
│  NestJS API  │ ────────────────────────► │ Identity Toolkit API │
│              │   debug_token (optional)  │ (Google)             │
│              │ ────────────────────────► │ Meta Graph API       │
└──────┬───────┘                           └─────────────────────┘
       │
       │  Upsert User + FacebookAccount
       │  Encrypt & store token
       │  Sync ad accounts, pages, Instagram
       │  Issue app JWT + refresh token
       ▼
┌──────────────┐
│  Dashboard   │  ← User logged in with app JWT
└──────────────┘
```

### Frontend Code Flow

| Step | File | Kya hota hai |
|------|------|--------------|
| 1 | `apps/web/src/app/login/page.tsx` | "Continue with Facebook" button |
| 2 | `apps/web/src/lib/firebase/facebook-auth.ts` | `signInWithFacebookPopup()` — Firebase popup |
| 3 | `apps/web/src/lib/firebase/oauth-config.ts` | Scopes ya `config_id` set karta hai |
| 4 | `apps/web/src/lib/auth/facebook-session.ts` | `authenticateWithBackend()` — API call |
| 5 | `apps/web/src/stores/auth-store.ts` | JWT save (Zustand + localStorage) |
| 6 | `apps/web/src/lib/api.ts` | Har API request mein Bearer token |

**`signInWithFacebookPopup()` kya return karta hai:**
```typescript
{
  accessToken: string;      // Facebook Graph token
  facebookUserId: string;
  firebaseUid: string;
  firebaseUser: User;       // Firebase user object
  name, email, pictureUrl
}
```

**Backend ko bheja jata hai (`POST /auth/facebook`):**
```json
{
  "accessToken": "EAAxxxxx...",
  "facebookUserId": "123456789",
  "firebaseIdToken": "eyJhbG...",
  "firebaseUid": "firebase-uid-abc",
  "name": "User Name",
  "email": "user@email.com",
  "pictureUrl": "https://..."
}
```

### Backend Code Flow

| Step | File | Kya hota hai |
|------|------|--------------|
| 1 | `auth.controller.ts` | `POST /auth/facebook` receive |
| 2 | `firebase-id-token.service.ts` | Firebase ID token verify (Identity Toolkit) |
| 3 | `facebook-token-validation.service.ts` | Meta `debug_token` + `/me` (best-effort) |
| 4 | `facebook-auth.service.ts` | Long-lived token exchange, user upsert |
| 5 | `meta-asset-sync.service.ts` | Ad accounts, pages, Instagram sync |
| 6 | `token-encryption.service.ts` | Facebook token encrypt karke DB mein save |
| 7 | `auth-token.service.ts` | App JWT + refresh token issue |

**Response mein milta hai:**
- `accessToken`, `refreshToken` (app JWT)
- `user` (id, email, role, org, permissions)
- `facebook` (profile info)
- `adAccounts[]` (discovered Meta ad accounts)
- `needsAccountSelection` (agar multiple accounts)
- `assetSync` (sync summary)

### Reconnect / Link Facebook

Agar user pehle se email se logged in hai aur Facebook link karna chahta hai:
- Same `POST /auth/facebook` with existing app JWT in `Authorization: Bearer ...` header
- Backend existing user se Facebook account link karega

### Manual Token (Firebase ke bina)

Agar Facebook popup kaam na kare:
1. App mein **Connect Meta** page par jao
2. [Graph API Explorer](https://developers.facebook.com/tools/explorer/) se token lo
3. `POST /api/v1/meta/connect-token` se connect karo

---

## 8. Facebook/Firebase Setup — Step by Step

> **Note:** Code pehle se likha hua hai. Aapko sirf **Meta Developer Console**, **Firebase Console**, aur **`.env`** configure karna hai.

### Step 1: Meta (Facebook) Developer App

1. [developers.facebook.com](https://developers.facebook.com/) → **Create App**
2. App type: **Business** (Marketing API ke liye)
3. **Settings → Basic** se copy karo:
   - **App ID** → `META_APP_ID`
   - **App Secret** → `META_APP_SECRET`
4. **Facebook Login → Settings:**

| Setting | Value |
|---------|-------|
| Client OAuth login | Yes |
| Web OAuth login | Yes |
| Login with JavaScript SDK | Yes |
| Valid OAuth Redirect URIs | `https://YOUR_PROJECT_ID.firebaseapp.com/__/auth/handler` |
| Allowed Domains for JS SDK | `YOUR_PROJECT_ID.firebaseapp.com`, `localhost` |

5. **Settings → Basic → App Domains:** `localhost`, `YOUR_PROJECT_ID.firebaseapp.com`
6. **Site URL:** `http://localhost:3000` (dev) ya production URL

### Step 2: Firebase Project

1. [Firebase Console](https://console.firebase.google.com/) → project banao (e.g. `meta-bulkads`)
2. **Authentication → Sign-in method → Facebook** enable karo
   - **Same App ID + App Secret** jo Meta app se copy kiye
3. **Project Settings → General → Your apps → Web** se config copy karo
4. **Authentication → Settings → Authorized domains** mein add karo:
   - `localhost`
   - `127.0.0.1`
   - Production domain

### Step 3: Facebook Login for Business (Recommended)

Agar error aaye: *"This app needs at least one supported permission"*

1. Meta Console → **Facebook Login for Business → Configurations**
2. **Add configuration** → permissions: `pages_show_list`, `ads_read`, `business_management`
3. **Configuration ID** copy karo → `.env` mein:

```env
NEXT_PUBLIC_FACEBOOK_LOGIN_CONFIG_ID=your_config_id_here
```

### Step 4: Environment Variables Set Karo

**Root `.env`** (copy from `.env.example`):

```env
# Meta App (Firebase Facebook provider ke SAATH SAME hona chahiye)
META_APP_ID=your_meta_app_id
META_APP_SECRET=your_meta_app_secret
FIREBASE_PROJECT_ID=your-firebase-project-id

# Firebase Web SDK (frontend)
NEXT_PUBLIC_FIREBASE_API_KEY=AIza...
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=your-project.firebaseapp.com
NEXT_PUBLIC_FIREBASE_PROJECT_ID=your-firebase-project-id
NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=your-project.appspot.com
NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=123456789
NEXT_PUBLIC_FIREBASE_APP_ID=1:123456789:web:abc123

# Facebook Login for Business (optional but recommended)
NEXT_PUBLIC_FACEBOOK_LOGIN_CONFIG_ID=your_config_id

# Token encryption (min 32 chars)
TOKEN_ENCRYPTION_KEY=your-32-char-minimum-secret-key-here

# JWT
JWT_SECRET=your-long-random-jwt-secret

# API URLs
NEXT_PUBLIC_API_URL=http://localhost:4000/api/v1
NEXT_PUBLIC_WS_URL=http://localhost:4000
CORS_ORIGIN=http://localhost:3000
FRONTEND_URL=http://localhost:3000
```

**Optional:** `apps/web/.env.local` mein bhi same `NEXT_PUBLIC_*` vars (Next.js override ke liye).

### Step 5: Local HTTPS (Facebook Login ke liye Zaroori)

Facebook login **localhost HTTP par kaam nahi karta** reliably. **ngrok** use karo:

1. ngrok install karo: `ngrok http 3000`
2. HTTPS URL open karo: `https://xxxx.ngrok-free.app/login`
3. Meta App Domains mein ngrok domain add karo
4. `.env` mein: `NEXT_PUBLIC_FRONTEND_URL=https://xxxx.ngrok-free.app`

Detail: `docs/NGROK_FACEBOOK_LOGIN.md`

### Step 6: Test Karo

```bash
pnpm dev                    # API + Web start
# Browser: https://your-ngrok-url/login
# "Continue with Facebook" click karo
```

**Diagnostics:**
```bash
# API debug endpoint (dev only)
curl http://localhost:4000/api/v1/auth/facebook/debug
```

Response mein `oauthReady`, `issues`, `firebaseConfigured` check karo.

### Step 7: MOCK_META Mode (Meta API only)

Agar abhi Meta app setup nahi karna:
```env
MOCK_META=true
LOCAL_DEV=true
SYNC_QUEUE=true
```
This mode mocks Meta asset/API calls only. It never bypasses Firebase Facebook provider verification and does not provide demo authentication. Use `MOCK_META=false` before any authorized live Meta test.

---

## 9. Bulk Ads Upload Pipeline

### User Journey

```
1. Login with Facebook
2. /upload-job → New job create
3. Campaign + Ad Set select/create
4. Creative folder upload (ZIP ya folders)
5. Validate → structure check
6. Launch → processing start
7. /jobs/[id] → real-time progress
8. Ads Meta par create (DRAFT ya PUBLISH)
```

### Processing Steps (per creative group)

```
UploadJob (QUEUED)
    │
    ▼
[1] Asset Upload  → Images Meta par upload (image hash)
    │
    ▼
[2] Creative      → Meta ad creative banaya (3 placements)
    │
    ▼
[3] Ad Creation   → Ad set mein ad attach
    │
    ▼
COMPLETED / PARTIALLY_FAILED / FAILED
```

### Local vs Production Queue

| Mode | Trigger | Engine |
|------|---------|--------|
| **Sync** (local) | `LOCAL_DEV=true` ya `SYNC_QUEUE=true` | `SyncQueueOrchestratorService` — in-process, no Redis |
| **BullMQ** (prod) | Redis available | `BullQueueOrchestratorService` — Redis queues, horizontal workers |

**Queues:** `asset-upload` → `creative` → `ad-creation` → `dead-letter`

### API Endpoints (Upload)

| Endpoint | Method | Kaam |
|----------|--------|------|
| `/jobs` | POST | Naya upload job |
| `/upload/jobs/:id/validate` | POST | Folder upload + validate |
| `/upload/jobs/:id/launch` | POST | Processing start |
| `/jobs/:id` | GET | Job status |
| `/jobs/:id/retry` | POST | Failed ads retry |

### WebSocket Progress

- Namespace: `/jobs`
- Auth: JWT in handshake
- Events: job progress updates (processed count, status)

---

## 10. Frontend (apps/web) Pages

| Route | Access | Description |
|-------|--------|-------------|
| `/login` | Public | Facebook-only login |
| `/dashboard` | Auth | Metrics overview |
| `/campaigns` | Auth | Campaign list |
| `/campaigns/new` | Auth | New campaign |
| `/jobs` | Auth | Upload jobs list |
| `/jobs/[id]` | Auth | Job detail + progress |
| `/upload-job` | Auth | 7-step upload wizard |
| `/creatives` | Auth | Creative inventory |
| `/meta-assets` | Auth | Ad accounts, pages, Instagram |
| `/connect-meta` | Auth | Meta connection setup |
| `/settings` | Auth | User/org settings |
| `/users` | Admin | User management |
| `/logs` | Admin | Audit logs |

**API connection:**
- HTTP: `apps/web/src/lib/api.ts` → `NEXT_PUBLIC_API_URL`
- Proxy: `next.config.ts` rewrites `/api/v1/*` → `localhost:4000` (ngrok HTTPS ke liye)
- State: Zustand (`auth-store`, `meta-store`)
- Server data: React Query

---

## 11. Landing Website

**Folder:** `landingwebsite/` · **Port:** 3001

| Page | URL |
|------|-----|
| Home | http://localhost:3001 |
| Features | /features |
| Pricing | /pricing |
| About | /about |
| Contact | /contact |
| Login | /login → redirects to `NEXT_PUBLIC_APP_URL/login` (port 3000) |

**Start:** `pnpm dev:landing` ya `pnpm dev:all`

**Lead capture:** `POST /api/leads` (landingwebsite internal API route)

---

## 12. Environment Variables

### Local Development Flags

| Variable | Default (dev) | Purpose |
|----------|---------------|---------|
| `LOCAL_DEV` | `true` | Local dev module, demo data |
| `SYNC_QUEUE` | `true` | In-process queue (Redis skip) |
| `MOCK_META` | `true` | Mock Meta API (no real Facebook) |

### Database

| Variable | Example |
|----------|---------|
| `DATABASE_URL` | `postgresql://bulkads:bulkads@localhost:5432/bulkads?...` |
| `DIRECT_DATABASE_URL` | `postgresql://bulkads:bulkads@localhost:5432/bulkads?schema=public` |

### Auth / Security

| Variable | Purpose |
|----------|---------|
| `JWT_SECRET` | Access token signing |
| `JWT_EXPIRES_IN` | Default `15m` |
| `JWT_REFRESH_EXPIRES_DAYS` | Default `7` |
| `TOKEN_ENCRYPTION_KEY` | Facebook tokens encrypt (min 32 chars) |

### Meta / Facebook

| Variable | Purpose |
|----------|---------|
| `META_APP_ID` | Meta app ID (= Firebase Facebook provider) |
| `META_APP_SECRET` | Meta app secret |
| `META_API_VERSION` | e.g. `v21.0` |
| `META_AD_ACCOUNT_ID` | Default ad account (optional) |
| `META_PAGE_ID` | Default page (optional) |
| `NEXT_PUBLIC_FACEBOOK_LOGIN_CONFIG_ID` | Facebook Login for Business config |

### Firebase

| Variable | Where |
|----------|-------|
| `FIREBASE_PROJECT_ID` | API (debug) |
| `NEXT_PUBLIC_FIREBASE_*` | Web frontend SDK |

### Frontend URLs

| Variable | Default |
|----------|---------|
| `NEXT_PUBLIC_API_URL` | `http://localhost:4000/api/v1` |
| `NEXT_PUBLIC_WS_URL` | `http://localhost:4000` |
| `NEXT_PUBLIC_FRONTEND_URL` | `http://localhost:3000` |
| `CORS_ORIGIN` | `http://localhost:3000` |

---

## 13. Local Development — Kaise Chalayein

### First Time Setup

```bash
# 1. Dependencies
pnpm install

# 2. Environment
cp .env.example .env
# .env edit karo (DATABASE_URL, JWT_SECRET, etc.)

# 3. Database + seed
pnpm local:setup
# Ye karta hai: docker postgres → migrate → seed → shared build

# 4. Start dev
pnpm dev
# API :4000 + Web :3000
```

### Daily Development

```bash
pnpm db:up          # Postgres start (agar band ho)
pnpm dev            # API + Web
pnpm dev:landing    # Landing page (alag terminal)
pnpm dev:all        # Teeno ek saath
```

### Useful Commands

```bash
pnpm dev:api              # Sirf API
pnpm dev:web              # Sirf Web
pnpm db:validate          # DB check
pnpm db:seed              # Re-seed
pnpm --filter @bulk-ads/api org:migrate   # Org tenancy backfill
```

### Administrator provisioning

The seed creates roles and an administrative record with an unreachable random legacy password value; there is no password login endpoint. The owner must provision the administrator’s Facebook identity through the approved database/operations process after Facebook login. Never use demo credentials.

---

## 14. Production Deployment

- **Docker Compose:** `pnpm docker:up` (postgres + redis + api + worker + web)
- **Kubernetes:** `k8s/` manifests (API, worker HPA 5–50 pods)
- **Required prod env:** `NODE_ENV=production`, strong `JWT_SECRET`, `TOKEN_ENCRYPTION_KEY`, `DIRECT_DATABASE_URL`, Redis, real `META_APP_ID/SECRET`, `MOCK_META=false`

Detail: `docs/DEPLOYMENT.md`, `docs/PRODUCTION_HARDENING_AUDIT.md`

---

## 15. Troubleshooting

### API start nahi hota (JobsService error)
- `QueueModule` mein `JobsModule` import hona chahiye (`forwardRef`)
- `.env` pehle load honi chahiye (`preload-env.ts`)

### Prisma: `DIRECT_DATABASE_URL` not found
- Root `.env` mein dono URLs set karo
- `pnpm install` root se (landingwebsite workspace mein hai)

### Seed: table does not exist
- `pnpm db:deploy` pehle chalao
- `DATABASE_URL` aur `DIRECT_DATABASE_URL` same DB point karein

### Facebook login fail

| Error | Fix |
|-------|-----|
| HTTPS required | ngrok use karo, localhost HTTP par mat try karo |
| Invalid Scopes: email | `email` scope OAuth mein mat add karo; config_id use karo |
| Wrong app name (Snapcart) | Firebase Facebook provider mein same `META_APP_ID` set karo |
| App not available | Facebook Login for Business config_id add karo |
| Popup blocked | Browser popups allow karo |

**Debug:** `GET http://localhost:4000/api/v1/auth/facebook/debug`

### Landing page nahi khulti
- `pnpm dev` landing start nahi karta
- `pnpm dev:landing` alag se chalao → http://localhost:3001

---

## 16. Important Files Reference

### Facebook / Firebase Auth

| File | Role |
|------|------|
| `apps/web/src/app/login/page.tsx` | Login UI + Facebook button |
| `apps/web/src/lib/firebase/config.ts` | Firebase SDK init |
| `apps/web/src/lib/firebase/facebook-auth.ts` | `signInWithFacebookPopup()` |
| `apps/web/src/lib/firebase/oauth-config.ts` | Scopes / config_id |
| `apps/web/src/lib/auth/facebook-session.ts` | Backend token exchange |
| `apps/web/src/stores/auth-store.ts` | JWT persistence |
| `apps/api/src/modules/auth/auth.controller.ts` | Auth REST endpoints |
| `apps/api/src/modules/auth/facebook-auth.service.ts` | Facebook login logic |
| `apps/api/src/modules/auth/firebase-id-token.service.ts` | Firebase token verify |
| `apps/api/src/modules/auth/facebook-token-validation.service.ts` | Meta token debug |
| `docs/META_SETUP.md` | Official Meta/Firebase setup |
| `docs/NGROK_FACEBOOK_LOGIN.md` | Local HTTPS Facebook login |

### Core Infrastructure

| File | Role |
|------|------|
| `apps/api/src/app.module.ts` | All modules register |
| `apps/api/src/main.ts` | API bootstrap |
| `apps/api/src/preload-env.ts` | Early .env load |
| `apps/api/prisma/schema.prisma` | Database schema |
| `apps/api/prisma/load-env.ts` | Prisma CLI env load |
| `apps/api/prisma.config.ts` | Prisma config |
| `packages/shared/` | Shared constants, queue names, permissions |
| `.env.example` | All env template |

### Documentation Index

| Doc | Topic |
|-----|-------|
| `docs/ARCHITECTURE.md` | System design |
| `docs/API.md` | REST API reference |
| `docs/DATABASE.md` | PostgreSQL setup |
| `docs/META_SETUP.md` | Facebook/Firebase setup |
| `docs/NGROK_FACEBOOK_LOGIN.md` | HTTPS local login |
| `docs/DEPLOYMENT.md` | Production deploy |
| `docs/TESTING.md` | Test strategy |
| `docs/SAAS_ORG_MIGRATION.md` | Multi-tenant orgs |

---

## Quick Checklist: Facebook Auth Implement Karna

- [ ] Meta Developer App banaya (Business type)
- [ ] Firebase project banaya, Facebook provider enable kiya
- [ ] **Same App ID/Secret** Firebase aur `.env` dono mein
- [ ] `NEXT_PUBLIC_FIREBASE_*` vars set kiye
- [ ] `META_APP_ID`, `META_APP_SECRET`, `TOKEN_ENCRYPTION_KEY` set kiye
- [ ] Facebook Login for Business `config_id` add kiya (recommended)
- [ ] Meta redirect URI: `https://PROJECT_ID.firebaseapp.com/__/auth/handler`
- [ ] ngrok HTTPS URL se login test kiya
- [ ] `GET /auth/facebook/debug` se verify kiya
- [ ] `MOCK_META=false` karke real Meta sync test kiya

---

*Last updated: June 2026 · Project: Meta_Bulk_Ads_creation / Meta Ad Studio*
