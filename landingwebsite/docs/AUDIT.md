# Landing Website Audit

**Project path:** `landingwebsite/`  
**Audit date:** June 2026

## Pre-implementation state

| Item | Finding |
|------|---------|
| Directory | **Empty** — no files, no framework, no configuration |
| Framework | None detected |
| Pages | None |
| Design system | None |
| Routing | None |
| SEO | None |
| Build | None |

## Decision

Built from scratch using **Next.js 15 (App Router)** + **TypeScript** + **Tailwind CSS** + **Framer Motion**, aligned with the main SaaS app (`apps/web`) stack for consistency and maintainability.

## Post-implementation stack

| Item | Implementation |
|------|----------------|
| Framework | Next.js 15, React 19 |
| Styling | Tailwind CSS 3, CSS variables, dark/light mode |
| Animation | Framer Motion |
| Icons | Lucide React |
| Fonts | Geist Sans / Geist Mono (Google Fonts) |
| Forms | Native + Zod validation |
| Lead storage | File-based JSON (`data/leads/`) via API route |
| SEO | `createMetadata`, sitemap, robots, JSON-LD, OG image |
| Analytics | Env-driven GA, GTM, Meta Pixel, PostHog |
| Port | 3001 (SaaS app on 3000) |

## Routing structure

```
/                   Homepage (all marketing sections)
/features           Feature detail
/pricing            Pricing cards (UI only)
/about              Company story
/contact            Contact, demo, waitlist forms
/privacy-policy     Legal
/terms-of-service   Legal
/data-deletion      Meta compliance
/blog               Placeholder
/login              Redirect → SaaS app
/api/leads          POST lead submissions
/sitemap.xml        Generated
/robots.txt         Generated
/opengraph-image    Dynamic OG image
```

## Design system

- **Aesthetic:** Stripe / Linear / Vercel-inspired SaaS
- **Components:** Glass cards, gradient mesh backgrounds, animated CTAs
- **Theme:** Class-based dark mode with localStorage persistence
- **Colors:** Meta-blue primary + violet/cyan accents (matches main app HSL tokens)

## Integration points

- `NEXT_PUBLIC_APP_URL` → SaaS login/register
- `NEXT_PUBLIC_SITE_URL` → canonical URLs, sitemap
- Lead API → ready for webhook/CRM/DB swap
- Pricing `stripePriceId: null` → ready for Stripe Price IDs
