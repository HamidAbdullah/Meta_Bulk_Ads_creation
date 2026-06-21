#!/usr/bin/env bash
set -euo pipefail

# Full VPS production deployment
# Usage: sudo bash scripts/deploy-vps.sh [SERVER_IP]

SERVER_IP="${1:-$(curl -sf ifconfig.me 2>/dev/null || hostname -I | awk '{print $1}')}"
APP_DIR="${APP_DIR:-$HOME/Meta_Bulk_Ads_creation}"
BASE_URL="http://${SERVER_IP}"

echo "==> Deploying Bulk Ads to ${SERVER_IP}"
echo "    App dir: ${APP_DIR}"

# --- Phase 3: VPS optimization ---
echo "==> Configuring VPS..."

if [[ ! -f /swapfile ]] && [[ $(free -m | awk '/Swap:/ {print $2}') -eq 0 ]]; then
  echo "==> Creating 2GB swap..."
  fallocate -l 2G /swapfile 2>/dev/null || dd if=/dev/zero of=/swapfile bs=1M count=2048
  chmod 600 /swapfile
  mkswap /swapfile
  swapon /swapfile
  grep -q '/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

mkdir -p /etc/docker
cat > /etc/docker/daemon.json << 'DOCKERJSON'
{
  "log-driver": "json-file",
  "log-opts": {
    "max-size": "10m",
    "max-file": "3"
  }
}
DOCKERJSON
systemctl restart docker 2>/dev/null || true

if command -v nginx >/dev/null 2>&1 && systemctl is-active nginx >/dev/null 2>&1; then
  systemctl stop nginx
  systemctl disable nginx
fi

if command -v ufw >/dev/null 2>&1; then
  ufw --force reset >/dev/null 2>&1 || true
  ufw default deny incoming
  ufw default allow outgoing
  ufw allow OpenSSH
  ufw allow 80/tcp
  ufw --force enable
fi

if ! command -v fail2ban-client >/dev/null 2>&1; then
  apt-get update -qq
  apt-get install -y -qq fail2ban >/dev/null 2>&1 || true
fi
if [[ -d /etc/fail2ban ]]; then
  cat > /etc/fail2ban/jail.local << 'F2B'
[sshd]
enabled = true
port = ssh
filter = sshd
logpath = /var/log/auth.log
maxretry = 5
bantime = 3600
F2B
  systemctl enable fail2ban 2>/dev/null || true
  systemctl restart fail2ban 2>/dev/null || true
fi

# --- Phase 2: Docker deploy ---
cd "$APP_DIR"

if [[ ! -f .env ]]; then
  echo "ERROR: Missing .env — run scripts/setup-server-env.sh locally and copy to server."
  exit 1
fi

echo "==> Setting up HTTPS tunnel for Facebook Login..."
chmod +x scripts/setup-https-tunnel.sh 2>/dev/null || true
SERVER_IP="$SERVER_IP" bash scripts/setup-https-tunnel.sh

TUNNEL_URL="$(cat .tunnel-url 2>/dev/null || true)"
if [[ -n "$TUNNEL_URL" ]]; then
  BASE_URL="$TUNNEL_URL"
  echo "==> Using HTTPS base URL: $BASE_URL"
fi

echo "==> Stopping old stack..."
docker compose -f docker-compose.prod.yml down 2>/dev/null || docker compose down 2>/dev/null || true

echo "==> Building and starting production stack (this may take 10-15 min)..."
docker compose -f docker-compose.prod.yml up --build -d

echo "==> Waiting for services..."
for i in $(seq 1 60); do
  if curl -sf "${BASE_URL}/api/v1/health" >/dev/null 2>&1; then
    echo "==> API healthy"
    break
  fi
  sleep 5
  if [[ "$i" -eq 60 ]]; then
    echo "ERROR: Health check failed. Logs:"
    docker compose -f docker-compose.prod.yml logs --tail=50 api
    exit 1
  fi
done

echo "=========================================="
echo " DEPLOYMENT SUCCESSFUL"
echo "=========================================="
if [[ -n "${TUNNEL_URL:-}" ]]; then
  echo " HTTPS Login: ${TUNNEL_URL}/app/login  (use this for Facebook)"
fi
echo " Landing:   http://${SERVER_IP}/"
echo " Dashboard: http://${SERVER_IP}/app  (redirects to HTTPS for Facebook)"
echo " Login:     http://${SERVER_IP}/app/login"
echo " API:       http://${SERVER_IP}/api/v1"
echo " Swagger:   http://${SERVER_IP}/api/docs"
echo " Health:    http://${SERVER_IP}/api/v1/health"
if [[ -f deploy/oauth-checklist.txt ]]; then
  echo ""
  echo " OAuth setup (required once): see deploy/oauth-checklist.txt"
fi
echo ""
docker compose -f docker-compose.prod.yml ps
