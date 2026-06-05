# Meta Ad Studio — Landing Website

Premium SaaS marketing site for [Meta Ad Studio](../apps/web).

## Quick start

```bash
cd landingwebsite
cp .env.example .env.local
pnpm install
pnpm dev
```

Open [http://localhost:3001](http://localhost:3001)

## Environment

| Variable | Description |
|----------|-------------|
| `NEXT_PUBLIC_SITE_URL` | Landing site URL (canonical, sitemap) |
| `NEXT_PUBLIC_APP_URL` | Main SaaS app URL for login CTAs |
| `NEXT_PUBLIC_GA_MEASUREMENT_ID` | Google Analytics 4 |
| `NEXT_PUBLIC_GTM_ID` | Google Tag Manager |
| `NEXT_PUBLIC_META_PIXEL_ID` | Meta Pixel |
| `NEXT_PUBLIC_POSTHOG_KEY` | PostHog project key |
| `LEADS_DATA_DIR` | Override lead storage directory |

## Pages

`/`, `/features`, `/pricing`, `/about`, `/contact`, `/privacy-policy`, `/terms-of-service`, `/data-deletion`, `/blog`, `/login`

## Lead submissions

`POST /api/leads` with JSON body:

```json
{
  "type": "newsletter|contact|demo|waitlist",
  "email": "user@example.com",
  "name": "Optional",
  "company": "Optional",
  "message": "Optional"
}
```

Stored in `data/leads/` as JSON files. Replace `storeLead()` in `src/lib/leads/store.ts` with CRM/webhook/DB when ready.

## Documentation

- [Audit](./docs/AUDIT.md)
- [Information Architecture](./docs/INFORMATION_ARCHITECTURE.md)
- [Stripe Integration (future)](./docs/STRIPE_INTEGRATION.md)

## Production

```bash
pnpm build
pnpm start
```

Set `NEXT_PUBLIC_SITE_URL` and `NEXT_PUBLIC_APP_URL` to production domains.
