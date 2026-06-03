# System Architecture

## Overview

Meta Ads Bulk Upload Platform is an event-driven, horizontally scalable system for creating thousands of Meta ads from structured creative folders.

```
┌─────────────┐     REST/WS      ┌─────────────┐     BullMQ      ┌─────────────┐
│  Next.js    │ ◄──────────────► │   NestJS    │ ◄─────────────► │   Workers   │
│  Frontend   │                  │     API     │                 │  (Queues)   │
└─────────────┘                  └──────┬──────┘                 └──────┬──────┘
                                        │                              │
                    ┌───────────────────┼───────────────────┬──────────┘
                    ▼                   ▼                   ▼
              ┌──────────┐       ┌──────────┐       ┌──────────────┐
              │PostgreSQL│       │  Redis   │       │ Meta Graph   │
              │ (Prisma) │       │ (BullMQ) │       │     API      │
              └──────────┘       └──────────┘       └──────────────┘
                    │
                    ▼
              ┌──────────┐
              │ Local/S3 │
              │ Storage  │
              └──────────┘
```

## Layers (Clean Architecture)

| Layer | Responsibility |
|-------|----------------|
| **Presentation** | Next.js pages, React Query, WebSocket client |
| **Application** | NestJS controllers, DTOs, orchestration |
| **Domain** | Validation rules, creative grouping (`@bulk-ads/shared`) |
| **Infrastructure** | Prisma, BullMQ, Meta API, S3, Redis |

## Upload Pipeline

1. **Validation Queue** (inline in API) — folder structure, index matching, file readability
2. **Asset Upload Queue** — upload images to Meta Ad Account (concurrency: 10)
3. **Creative Queue** — create Meta ad creatives (concurrency: 5)
4. **Ad Creation Queue** — create ads attached to ad set (concurrency: 5)
5. **Publish Queue** — draft vs active status
6. **Retry Queue** — failed items with exponential backoff
7. **Dead Letter Queue** — permanent failures for admin review

## Scale Strategy (10,000+ ads)

- **Batch enqueue**: 50 creative groups per bulk add
- **Horizontal workers**: scale K8s worker pods (HPA 5–50)
- **Rate limiting**: configurable Meta API interval (default 100ms)
- **Idempotent steps**: asset hash → creative → ad with DB state tracking
- **Partial failure**: job completes as `PARTIALLY_FAILED` with per-creative retry

## Security

- JWT access + refresh token rotation
- RBAC with permission guards on every endpoint
- Audit logs for auth and Meta connect events
- Helmet, CORS, throttling, input validation (class-validator)
- Secrets via K8s Secrets / env (never committed)

## Observability

- Structured logging (Pino) with request redaction
- Job logs per upload job
- WebSocket real-time progress
- Health endpoint for K8s probes
- Dead letter table for failed queue jobs
