import { isMetaAccountDbId } from '@/lib/meta-account-id';

/** Centralized React Query keys — include account filter for cache isolation */

/** Query key prefixes cleared when switching Meta ad accounts. */
export const ACCOUNT_SCOPED_QUERY_PREFIXES = [
  'campaigns',
  'meta-account-campaigns',
  'jobs',
  'job',
  'creatives',
  'dashboard',
  'meta-pages',
  'meta-instagram',
  'meta-validate-launch-assets',
  'meta-status',
  'meta-facebook-accounts',
  'ad-insights',
  'briefing',
  'growth-hub',
  'audience-intel',
  'creative-intel',
  'pixels',
  'cta-options',
  'objective-compatibility',
  'ad-sets',
] as const;

export function isAccountScopedQueryKey(key: readonly unknown[]): boolean {
  const head = key[0];
  return typeof head === 'string' && (ACCOUNT_SCOPED_QUERY_PREFIXES as readonly string[]).includes(head);
}

export const queryKeys = {
  metaAccounts: () => ['meta-accounts'] as const,
  metaStatus: () => ['meta-status'] as const,
  metaPages: (accountId: string | null) => ['meta-pages', accountId ?? 'none'] as const,
  metaInstagram: (accountId: string | null) => ['meta-instagram', accountId ?? 'none'] as const,
  campaigns: (accountId: string | null) => ['campaigns', accountId ?? 'all'] as const,
  /** Slim campaign list for upload wizard — do not share key with `campaigns`. */
  metaAccountCampaigns: (accountId: string) => ['meta-account-campaigns', accountId] as const,
  jobs: (accountId: string | null, page: number, status?: string, search?: string) =>
    ['jobs', accountId ?? 'all', page, status ?? 'all', search ?? ''] as const,
  creatives: (accountId: string | null, page: number, segments = 'all', dateKey = 'last_7d') =>
    ['creatives', accountId ?? 'all', page, segments, dateKey] as const,
  dashboard: (accountId: string | null, dateKey = 'last_7d') =>
    ['dashboard', accountId ?? 'all', dateKey] as const,
  adInsights: (accountId: string | null, datePreset: string) =>
    ['ad-insights', accountId ?? 'all', datePreset] as const,
  briefing: (accountId: string | null, datePreset: string) =>
    ['briefing', accountId ?? 'all', datePreset] as const,
  growthHub: (accountId: string | null, datePreset: string) =>
    ['growth-hub', accountId ?? 'all', datePreset] as const,
  audienceIntel: (accountId: string | null, datePreset: string) =>
    ['audience-intel', accountId ?? 'all', datePreset] as const,
  creativeIntel: (accountId: string | null, datePreset: string) =>
    ['creative-intel', accountId ?? 'all', datePreset] as const,
};

/** Only attach metaAccountId when it is the MetaAccount database UUID. */
export function resolveMetaAccountQueryId(accountId: string | null): string | null {
  if (!accountId) return null;
  if (!isMetaAccountDbId(accountId)) {
    if (typeof console !== 'undefined') {
      console.warn('[query] Skipping invalid metaAccountId query param (expected UUID):', accountId);
    }
    return null;
  }
  return accountId;
}

export function withMetaAccountParam(
  base: string,
  accountId: string | null,
  extra?: Record<string, string | number | undefined>,
): string {
  const params = new URLSearchParams();
  const dbId = resolveMetaAccountQueryId(accountId);
  if (dbId) params.set('metaAccountId', dbId);
  if (extra) {
    for (const [k, v] of Object.entries(extra)) {
      if (v !== undefined && v !== '') params.set(k, String(v));
    }
  }
  const qs = params.toString();
  return qs ? `${base}?${qs}` : base;
}
