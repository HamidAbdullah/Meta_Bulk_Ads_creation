#!/usr/bin/env bash
# Prints the active ngrok HTTPS URL (requires ngrok running with web UI on :4040)
set -e
URL=$(curl -s http://127.0.0.1:4040/api/tunnels | python3 -c "
import sys, json
data = json.load(sys.stdin)
tunnels = data.get('tunnels', [])
for t in tunnels:
    if t.get('proto') == 'https':
        print(t['public_url'])
        break
" 2>/dev/null || true)
if [ -z "$URL" ]; then
  echo "No ngrok tunnel found. Run: npx ngrok http 3000"
  exit 1
fi
echo "Ngrok URL: $URL"
echo "Login:    $URL/login"
HOST=$(echo "$URL" | sed -E 's|https?://||')
echo ""
echo "Update .env:"
echo "  FRONTEND_URL=$URL"
echo "  CORS_ORIGIN=$URL,http://localhost:3000"
echo "  (and apps/web/.env.local NEXT_PUBLIC_FRONTEND_URL=$URL)"
echo "Meta/Firebase authorized domain: $HOST"
