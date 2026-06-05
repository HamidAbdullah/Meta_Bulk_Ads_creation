# Meta Ads Bulk Upload Platform

Production-ready platform for bulk-creating Meta ads from structured creative folders (1080×1080, 1080×1920, 1200×628).

## Features

- Firebase Auth (Facebook) + Meta Marketing API integration
- 7-step upload wizard with validation report
- BullMQ pipeline: assets → creatives → ads → publish
- Real-time WebSocket job progress
- RBAC (Admin, Manager, Operator, Viewer)
- Horizontal scaling (Docker, Kubernetes HPA)
- Local + S3-compatible storage

## Monorepo Structure

```
BulkAdsCreation/
├── apps/
│   ├── api/          # NestJS backend
│   └── web/          # Next.js 15 frontend
├── packages/
│   └── shared/       # Types, constants, validation
├── docs/             # Architecture, API, deployment
├── k8s/              # Kubernetes manifests
└── docker-compose.yml
```

## Quick Start (Local)

Uses **PostgreSQL** (Docker), **no Redis** in sync-queue mode, and a **mock Meta API**. No Facebook app required for basic dev.

```bash
pnpm install
cp .env.example .env
pnpm local:setup   # Postgres + migrations + admin user + demo Meta account
pnpm dev
```

| Service | URL |
|---------|-----|
| Web | http://localhost:3000 |
| API | http://localhost:4000/api/v1 |
| Swagger | http://localhost:4000/api/docs |

**Default login:** `admin@bulkads.local` / `Admin123!@#`

See [docs/DATABASE.md](docs/DATABASE.md) for connection pooling, migrations, and production checks.

## Quick Start (Docker — full stack)

```bash
cp .env.example .env
docker compose up -d
```

API and worker containers run `prisma migrate deploy` on startup.

## Creative Folder Format

```
MainFolder/
├── 1080X1080/001.jpg
├── 1080X1920/001.jpg
└── 1200X628/001.jpg   → Creative #001
```

## Documentation

- [Database (PostgreSQL)](docs/DATABASE.md)
- [Meta / Firebase setup](docs/META_SETUP.md)
- [Architecture](docs/ARCHITECTURE.md)
- [API Reference](docs/API.md)
- [Deployment](docs/DEPLOYMENT.md)
- [Testing](docs/TESTING.md)

## Tech Stack

| Layer | Stack |
|-------|-------|
| Frontend | Next.js 15, TypeScript, Tailwind, shadcn-style UI, React Query, Zustand, RHF, Zod |
| Backend | NestJS, Prisma, PostgreSQL, Redis, BullMQ |
| Auth | Firebase (Facebook Provider) + JWT + Refresh tokens, RBAC |
| Deploy | Docker, Docker Compose, Kubernetes |

## License

Proprietary — InnspirovateTech
