/** Centralized React Query keys — include account filter for cache isolation */

export const queryKeys = {
  metaAccounts: () => ['meta-accounts'] as const,
  metaStatus: () => ['meta-status'] as const,
  campaigns: (accountId: string | null) => ['campaigns', accountId ?? 'all'] as const,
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

export function withMetaAccountParam(
  base: string,
  accountId: string | null,
  extra?: Record<string, string | number | undefined>,
): string {
  const params = new URLSearchParams();
  if (accountId) params.set('metaAccountId', accountId);
  if (extra) {
    for (const [k, v] of Object.entries(extra)) {
      if (v !== undefined && v !== '') params.set(k, String(v));
    }
  }
  const qs = params.toString();
  return qs ? `${base}?${qs}` : base;
}
