# Meta API Rate Limit Protection — Inventory & Architecture

## Executive Summary

Bulk ad creation was flooding Meta Graph API with **20 concurrent asset uploads**, **10 concurrent creatives**, and **10 concurrent ad creates**, each with only **100ms** spacing. A 100-creative job could drive **400+ Meta calls** in minutes, triggering error **#4** (application request limit).

This report inventories all Meta API usage and documents the protection system implemented in this codebase.

---

## Phase 1 — Meta API Inventory

### Central Hub

All Graph API traffic flows through **`MetaApiService`**, which schedules every request via **`MetaRateLimitService`**.

### Endpoints

| Category | Graph Path | Method | Trigger |
|----------|-----------|--------|---------|
| Permissions | `me/permissions` | GET | Login, diagnostic |
| Token | `me`, `debug_token` | GET | Auth |
| Ad accounts | `me/adaccounts`, business owned/client | GET | Sync, login |
| Businesses | `me/businesses` | GET | Sync |
| Pages | `me/accounts` | GET | Sync |
| Instagram | `/{page}/instagram_accounts` | GET | Sync, creative |
| Campaigns | `act_{id}/campaigns` | GET/POST | Builder, sync |
| Ad sets | `/{campaign}/adsets`, `act_{id}/adsets` | GET/POST | Builder, wizard |
| Images | `act_{id}/adimages` | POST | Asset worker (**3×/creative**) |
| Creatives | `act_{id}/adcreatives` | POST | Creative worker |
| Ads | `act_{id}/ads` | POST | Ad worker |
| Insights | `act_{id}/insights`, page insights | GET | Dashboard |
| Pixels / CTA | `adspixels`, adcreatives list | GET | Builder |

### Bulk Upload Flow

```
POST /upload/jobs/:id/launch
  → QueueOrchestrator.startJob()
  → asset-upload (×N groups) → uploadImage ×3 [cache-aware]
  → creative → createAdCreative
  → ad-creation → createAd
```

Campaign/ad set are **selected in wizard** — not recreated per ad.

### Prior Bottlenecks

| Issue | Before | After |
|-------|--------|-------|
| Asset concurrency | 20 | `META_ASSET_UPLOAD_CONCURRENCY` (2) |
| Creative concurrency | 10 | `META_CREATIVE_CONCURRENCY` (2) |
| Ad concurrency | 10 | `META_AD_CREATION_CONCURRENCY` (3) |
| Global spacing | 100ms local | 2 concurrent + 1000ms interval |
| Duplicate images | Always upload | SHA-256 cache |
| Meta #4 retry | Generic | 5/15/30/60/120s |
| Adaptive throttle | None | Usage headers |
| Launch at 99% usage | Allowed | Blocked |

---

## Phase 2 — Architecture

```mermaid
flowchart TB
  FE[Frontend] --> API[NestJS API]
  API --> Q[BullMQ]
  Q --> W[Workers]
  W --> RL[MetaRateLimitService]
  RL --> META[Graph API]
  META -->|usage headers| RL
  W --> CACHE[(meta_image_cache)]
```

### Queues

| Queue | Worker | Default Concurrency |
|-------|--------|---------------------|
| asset-upload | AssetUploadProcessor | 2 |
| creative | CreativeProcessor | 2 |
| ad-creation | AdCreationProcessor | 3 |
| retry | RetryProcessor | 2 |

Local dev: `JobPipelineService` with `META_SYNC_PARALLEL=2`.

### Rate Limiter

- FIFO queue, max concurrent + min interval from env
- Reads `X-App-Usage`, `X-Ad-Account-Usage`, `X-Business-Use-Case-Usage`
- ≥70% slow, ≥95% pause, ≥99% stop new jobs
- Auto-resume when usage drops

### Retry (errors 4, 17, 613, 80004, HTTP 429)

5s → 15s → 30s → 60s → 120s. Individual failures do not stop the batch.

### Asset Cache

`meta_image_cache`: `(organization_id, meta_account_id, content_hash) → meta_image_hash`

### Campaign / Ad Set Reuse

`META_CAMPAIGN_REUSE_STRATEGY=name_match` — skip Meta create if DB record exists with same name.

### Monitoring

- `GET /api/v1/meta/rate-limit/metrics`
- `GET /api/v1/jobs/monitoring/meta-pipeline`

### Batch API

Not used for writes yet (complex error handling). Candidate for future read batching (insights sync).

---

## Files

| File | Role |
|------|------|
| `meta-rate-limit.service.ts` | Global limiter |
| `meta-image-cache.service.ts` | Image dedup |
| `meta-resource-reuse.service.ts` | Campaign/ad set reuse |
| `meta-queue.config.ts` | Worker concurrency |
| `meta-api.service.ts` | All Graph calls via limiter |
| `meta-pipeline-monitoring.service.ts` | Dashboard metrics |
| Processors + orchestrators | Lower concurrency, launch guards |

---

## Estimated Impact

| Metric | Before | After |
|--------|--------|-------|
| Peak concurrent Meta calls | 20–30+ | 2 |
| Image calls (repeat assets) | 3× creatives | 0.6–1.8× |
| Bulk scale before #4 | ~50 ads | 1000+ (queued) |

---

## Setup

```bash
pnpm db:deploy   # applies meta_image_cache migration
```

Production env (see `.env.example`):

```env
META_MAX_CONCURRENT_REQUESTS=2
META_MIN_REQUEST_INTERVAL_MS=1000
META_ASSET_UPLOAD_CONCURRENCY=2
META_CREATIVE_CONCURRENCY=2
META_AD_CREATION_CONCURRENCY=3
```
