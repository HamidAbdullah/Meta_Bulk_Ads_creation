# Production Deployment Guide

## Prerequisites

- Node.js 20+, pnpm 9+
- Docker & Docker Compose (local/staging)
- Kubernetes cluster (production)
- Meta Developer App with Marketing API access
- PostgreSQL 16+, Redis 7+

## Local Development

```bash
cp .env.example .env
# Edit META_APP_ID, META_APP_SECRET, META_PAGE_ID

pnpm install
pnpm local:setup   # starts Postgres, runs migrations, seeds
pnpm dev
```

- API: http://localhost:4000
- Web: http://localhost:3000
- Swagger: http://localhost:4000/api/docs

Default admin: `admin@bulkads.local` / `Admin123!@#`

## Docker Compose (Full Stack)

```bash
export JWT_SECRET=$(openssl rand -hex 32)
export META_APP_ID=your_app_id
export META_APP_SECRET=your_secret
export META_PAGE_ID=your_page_id
docker compose up --build
```

## Kubernetes

1. Create namespace and secrets:
```bash
kubectl apply -f k8s/namespace.yaml
kubectl create secret generic bulk-ads-secrets -n bulk-ads \
  --from-literal=DATABASE_URL=postgresql://... \
  --from-literal=DIRECT_DATABASE_URL=postgresql://... \
  --from-literal=JWT_SECRET=... \
  --from-literal=META_APP_SECRET=...
```

2. Apply manifests:
```bash
kubectl apply -f k8s/configmap.yaml
kubectl apply -f k8s/api-deployment.yaml
kubectl apply -f k8s/worker-deployment.yaml
kubectl apply -f k8s/hpa.yaml
```

3. Run migrations via init job or CI pipeline before traffic.

## Environment Variables

See `.env.example` for full list. Critical production vars:

| Variable | Description |
|----------|-------------|
| DATABASE_URL | Pooled PostgreSQL connection (API/worker) |
| DIRECT_DATABASE_URL | Direct Postgres URL for migrations (required in production) |
| REDIS_HOST | BullMQ broker |
| JWT_SECRET | 32+ char random string |
| META_APP_ID/SECRET | Meta OAuth |
| META_PAGE_ID | Facebook Page for creatives |
| STORAGE_PROVIDER | `local` or `s3` |
| S3_* | When using S3-compatible storage |

## Scaling Checklist

- [ ] API replicas ≥ 3 behind load balancer (sticky sessions for WS optional)
- [ ] Worker replicas scale with queue depth (HPA on CPU)
- [ ] Redis cluster or managed ElastiCache
- [ ] RDS PostgreSQL with connection pooling (PgBouncer)
- [ ] S3 for creative storage in multi-node setups
- [ ] Meta rate limits tuned per ad account tier

## Monitoring

- Health: `GET /api/v1/health`
- Logs: aggregate Pino JSON via ELK/Datadog
- Queue: BullMQ Board or Redis metrics
- Alerts: failed job rate, DLQ depth, token expiry
