export type DatePreset =
  | 'today'
  | 'last_3d'
  | 'last_7d'
  | 'last_14d'
  | 'last_15d'
  | 'last_30d'
  | 'custom';

export type ApiDatePreset = Exclude<DatePreset, 'custom'> | 'last_14d';

export const DATE_PRESETS: { value: DatePreset; label: string; apiPreset?: ApiDatePreset }[] = [
  { value: 'today', label: 'Today', apiPreset: 'today' },
  { value: 'last_3d', label: 'Last 3 Days', apiPreset: 'last_3d' },
  { value: 'last_7d', label: '7 Days', apiPreset: 'last_7d' },
  { value: 'last_15d', label: 'Last 15 Days', apiPreset: 'last_15d' },
  { value: 'last_30d', label: 'Last 30 Days', apiPreset: 'last_30d' },
  { value: 'custom', label: 'Custom Range' },
];

export type DateFilterValue =
  | { mode: 'preset'; preset: ApiDatePreset }
  | { mode: 'custom'; since: string; until: string };

export function toDateFilterQuery(filter: DateFilterValue): Record<string, string> {
  if (filter.mode === 'custom') {
    return { since: filter.since, until: filter.until };
  }
  return { datePreset: filter.preset };
}

export function presetToApiPreset(preset: DatePreset): ApiDatePreset {
  const found = DATE_PRESETS.find((p) => p.value === preset);
  if (found?.apiPreset) return found.apiPreset;
  if (preset === 'last_14d') return 'last_14d';
  return 'last_7d';
}

export type AiInsightImpact = 'high' | 'medium' | 'warning' | 'info';

export type AiInsightItem = {
  id: string;
  impact: AiInsightImpact;
  title: string;
  body: string;
  action?: string;
  metric?: string;
};

export type BriefingResponse =
  | {
      available: true;
      metaAccountName: string;
      datePreset: string;
      currency: string;
      provider: string;
      items: AiInsightItem[];
      generatedAt: string;
    }
  | {
      available: false;
      reason: string;
      message: string;
      fix?: string;
      provider: string;
      items: AiInsightItem[];
    };

export type GrowthHubResponse =
  | {
      available: true;
      metaAccountName: string;
      datePreset: string;
      currency: string;
      metrics: {
        spend: number;
        revenue: number;
        roas: number;
        mer: number;
        purchases: number;
        cpp: number;
        aov: number;
        impressions: number;
        clicks: number;
        ctr: number;
        cpc: number;
        cpm: number;
        reach: number;
        frequency: number;
      };
      daily: Array<{ date: string; spend: number; impressions: number; clicks: number }>;
      campaigns: Array<{
        campaignId: string;
        campaignName: string;
        spend: number;
        ctr: number;
        clicks: number;
        impressions: number;
      }>;
      analysis: {
        whatHappened: string;
        whyHappened: string;
        recommendedActions: string[];
        provider: string;
      };
      conversionDataAvailable: boolean;
      conversionNote?: string;
    }
  | { available: false; reason: string; message: string; fix?: string };

export type AudienceResponse =
  | {
      available: true;
      metaAccountName: string;
      datePreset: string;
      funnel: Array<{ stage: string; count: number; available: boolean; note?: string }>;
      categories: Array<{ name: string; description: string; size: number; requiresPixel?: boolean }>;
      agingWindows: Array<{ days: number; label: string; warmAudience: number; hotAudience: number }>;
      aiInsights: AiInsightItem[];
      provider: string;
    }
  | { available: false; reason: string; message: string; fix?: string };

export type CreativeIntelligenceResponse =
  | {
      available: true;
      metaAccountName: string;
      datePreset: string;
      currency: string;
      creatives: Array<{
        id: string;
        name: string;
        spend: number;
        ctr: number;
        cpc: number;
        cpm: number;
        revenue: number;
        purchases: number;
        roas: number;
        frequency: number;
        impressions: number;
        clicks: number;
        category: string;
        signals: string[];
      }>;
      grouped: Record<string, unknown[]>;
      leaderboard: {
        topRevenueDriver: { name: string; spend: number } | null;
        topScalingCreative: { name: string; ctr: number } | null;
        mostFatigued: { name: string; ctr: number } | null;
      };
      note?: string;
    }
  | { available: false; reason: string; message: string; fix?: string };

export function formatCompact(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(Math.round(n));
}

export function formatSpend(n: number, currency = 'USD'): string {
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(n);
  } catch {
    return `${currency} ${n.toFixed(2)}`;
  }
}
