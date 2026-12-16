import {
  PLAN_ENTITLEMENTS,
  type CreditWalletSummary,
  type BillingPlanId as CreditBillingPlanId,
} from './credits';

export type BillingPlanId = CreditBillingPlanId;
export const BILLING_PLANS = {
  free: {
    id: 'free',
    name: 'Free',
    price: 0,
    period: 'month',
    description: 'Manual publishing with a small monthly credit grant.',
    features: [
      `${PLAN_ENTITLEMENTS.free.monthlyCreditGrant} credits / month`,
      '1 Meta ad account',
      'Manual campaign & ad publishing',
      'No bulk upload or AdPilot',
    ],
  },
  starter: {
    id: 'starter',
    name: 'Starter',
    price: 49,
    period: 'month',
    description: 'Bulk publishing for freelancers and small teams.',
    features: [
      `${PLAN_ENTITLEMENTS.starter.monthlyCreditGrant.toLocaleString()} credits / month`,
      'Bulk upload & publish',
      '3 Meta ad accounts',
      'Audience builder',
    ],
  },
  pro: {
    id: 'pro',
    name: 'Pro',
    price: 149,
    period: 'month',
    description: 'Full AdPilot command center for media buyers.',
    features: [
      `${PLAN_ENTITLEMENTS.pro.monthlyCreditGrant.toLocaleString()} credits / month`,
      'AdPilot recommendations & analytics',
      '10 Meta ad accounts',
      'Automation & API access',
    ],
  },
  agency: {
    id: 'agency',
    name: 'Agency',
    price: 399,
    period: 'month',
    description: 'High-volume credit grant for agencies.',
    features: [
      `${PLAN_ENTITLEMENTS.agency.monthlyCreditGrant.toLocaleString()} credits / month`,
      'Up to 50 Meta ad accounts',
      'Team seats & white label',
      'Priority capacity',
    ],
  },
} as const;

export type PaidBillingPlanId = Exclude<BillingPlanId, 'free'>;

export type BillingPlanSummary = {
  id: BillingPlanId;
  name: string;
  /** Display price in major currency units (e.g. dollars). Synced from Polar when available. */
  price: number;
  /** Raw Polar price in cents when synced. */
  priceCents: number | null;
  currency: string;
  period: string;
  description: string;
  features: readonly string[];
  polarProductId: string | null;
  polarProductName: string | null;
  checkoutEnabled: boolean;
  priceSource: 'polar' | 'fallback';
  monthlyCreditGrant: number;
};

export type OrganizationSubscriptionSummary = {
  plan: BillingPlanId;
  status: string;
  polarConfigured: boolean;
  polarCustomerId: string | null;
  polarSubscriptionId: string | null;
  polarProductId: string | null;
  periodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  credits: CreditWalletSummary;
};

export * from './credits';
