# Stripe Integration Guide (Future)

Pricing UI is implemented in `src/content/pricing.ts` and `src/components/marketing/pricing-cards.tsx`. **No payments are active.**

## Current state

Each plan includes:

```typescript
{
  id: 'pro',
  name: 'Pro',
  price: 149,
  stripePriceId: null,  // ← set when Stripe products exist
  // ...
}
```

CTAs currently link to `NEXT_PUBLIC_APP_URL/login` (Free/Starter/Pro) or `/contact` (Agency).

## Phase 3 integration steps

### 1. Stripe Dashboard

Create Products and recurring Prices for:

| Plan | Suggested Price ID env var |
|------|---------------------------|
| Free | No Stripe price (app-side only) |
| Starter | `STRIPE_PRICE_STARTER` |
| Pro | `STRIPE_PRICE_PRO` |
| Agency | `STRIPE_PRICE_AGENCY` or custom sales |

### 2. Update pricing content

```typescript
// src/content/pricing.ts
stripePriceId: process.env.NEXT_PUBLIC_STRIPE_PRICE_PRO ?? null,
```

Or hardcode Price IDs after creation: `price_1ABC...`

### 3. Checkout flow (SaaS app, not landing)

Recommended architecture:

```
Landing /pricing → "Get Started" with ?plan=pro
    ↓
SaaS app /register?plan=pro
    ↓
API POST /billing/checkout-session { priceId, orgId }
    ↓
Stripe Checkout → webhook → Subscription table
```

Landing site should **not** handle Stripe secret keys. Only publish **publishable** key if using Stripe Pricing Table embed:

```html
<!-- Optional future embed on /pricing -->
<script async src="https://js.stripe.com/v3/pricing-table.js"></script>
<stripe-pricing-table pricing-table-id="prctbl_..." publishable-key="pk_live_..." />
```

### 4. Webhook events (SaaS API)

Handle in `apps/api` (already has `Subscription` model):

- `checkout.session.completed`
- `customer.subscription.updated`
- `customer.subscription.deleted`
- `invoice.payment_failed`

Update `Subscription.plan`, `status`, `stripeCustomerId`, `stripeSubscriptionId`.

### 5. Feature gating

Map plans to limits (defined in pricing cards copy):

| Plan | Ad accounts | Creatives/mo |
|------|-------------|--------------|
| Free | 1 | 50 |
| Starter | 3 | 500 |
| Pro | 10 | 5,000 |
| Agency | Unlimited | Unlimited |

Enforce in SaaS API using `UsageRecord` + subscription plan.

### 6. Landing page changes when live

1. Set `stripePriceId` on each plan  
2. Replace `appLoginUrl` buttons with checkout or `?plan=` deep links  
3. Remove "Stripe checkout coming soon" helper text  
4. Add "Manage billing" link in SaaS app settings  

## Environment variables (future)

```bash
# Landing (optional Pricing Table only)
NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY=pk_live_...

# SaaS API (required for checkout)
STRIPE_SECRET_KEY=sk_live_...
STRIPE_WEBHOOK_SECRET=whsec_...
STRIPE_PRICE_STARTER=price_...
STRIPE_PRICE_PRO=price_...
STRIPE_PRICE_AGENCY=price_...
```

## Testing

Use Stripe test mode + [test clocks](https://stripe.com/docs/billing/testing) before production.
