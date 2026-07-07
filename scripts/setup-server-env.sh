#!/usr/bin/env bash
# Creates production .env for VPS deployment (run locally before deploy)
set -euo pipefail

SERVER_IP="${1:?Usage: setup-server-env.sh <SERVER_IP>}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
BASE_URL="http://${SERVER_IP}"

JWT_SECRET="$(openssl rand -hex 32)"
TOKEN_KEY="$(openssl rand -hex 32)"
POSTGRES_PASSWORD="bulkads"

cat > /tmp/bulkads-prod.env <<EOF
# Production — $(date -u +%Y-%m-%dT%H:%M:%SZ)
NODE_ENV=production
LOCAL_DEV=false
SYNC_QUEUE=false
MOCK_META=false

POSTGRES_PASSWORD=${POSTGRES_PASSWORD}

DATABASE_URL=postgresql://bulkads:${POSTGRES_PASSWORD}@postgres:5432/bulkads?schema=public&connection_limit=10&pool_timeout=20
DIRECT_DATABASE_URL=postgresql://bulkads:${POSTGRES_PASSWORD}@postgres:5432/bulkads?schema=public

PORT=4000
LOG_LEVEL=info
CORS_ORIGIN=${BASE_URL},${BASE_URL}/app
FRONTEND_URL=${BASE_URL}/app
WEB_URL=${BASE_URL}/app

JWT_SECRET=${JWT_SECRET}
JWT_EXPIRES_IN=15m
JWT_REFRESH_EXPIRES_DAYS=7
TOKEN_ENCRYPTION_KEY=${TOKEN_KEY}

REDIS_HOST=redis
REDIS_PORT=6379

STORAGE_PROVIDER=local
STORAGE_LOCAL_PATH=/app/uploads

NEXT_PUBLIC_BASE_PATH=/app
NEXT_PUBLIC_API_URL=${BASE_URL}/api/v1
NEXT_PUBLIC_WS_URL=${BASE_URL}
NEXT_PUBLIC_FRONTEND_URL=${BASE_URL}/app
NEXT_PUBLIC_APP_URL=${BASE_URL}/app
NEXT_PUBLIC_SITE_URL=${BASE_URL}

META_REDIRECT_URI=${BASE_URL}/api/v1/meta/callback
EOF

if [[ -f "${ROOT}/.env" ]]; then
  while IFS= read -r line || [[ -n "$line" ]]; do
    [[ "$line" =~ ^# ]] && continue
    [[ -z "$line" ]] && continue
    key="${line%%=*}"
    case "$key" in
      LOCAL_DEV|SYNC_QUEUE|MOCK_META|DATABASE_URL|DIRECT_DATABASE_URL|PORT|NODE_ENV|LOG_LEVEL|CORS_ORIGIN|FRONTEND_URL|WEB_URL|JWT_SECRET|TOKEN_ENCRYPTION_KEY|REDIS_HOST|REDIS_PORT|STORAGE_PROVIDER|STORAGE_LOCAL_PATH|NEXT_PUBLIC_BASE_PATH|NEXT_PUBLIC_API_URL|NEXT_PUBLIC_WS_URL|NEXT_PUBLIC_FRONTEND_URL|NEXT_PUBLIC_APP_URL|NEXT_PUBLIC_SITE_URL|META_REDIRECT_URI|POSTGRES_PASSWORD)
        continue
        ;;
    esac
    echo "$line" >> /tmp/bulkads-prod.env
  done < "${ROOT}/.env"
fi

echo "/tmp/bulkads-prod.env"
