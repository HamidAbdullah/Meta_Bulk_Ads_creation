export type DatePreset =
  | 'today'
  | 'last_3d'
  | 'last_7d'
  | 'last_14d'
  | 'last_28d'
  | 'last_30d'
  | 'last_90d'
  | 'custom';

/** Values accepted by Meta Marketing / Page Insights date_preset parameter. */
export type ApiDatePreset =
  | 'today'
  | 'last_3d'
  | 'last_7d'
  | 'last_14d'
  | 'last_28d'
  | 'last_30d'
  | 'last_90d';

export const DATE_PRESETS: { value: DatePreset; label: string; apiPreset: ApiDatePreset }[] = [
  { value: 'today', label: 'Today', apiPreset: 'today' },
  { value: 'last_3d', label: 'Last 3 Days', apiPreset: 'last_3d' },
  { value: 'last_7d', label: '7 Days', apiPreset: 'last_7d' },
  { value: 'last_14d', label: 'Last 14 Days', apiPreset: 'last_14d' },
  { value: 'last_28d', label: 'Last 28 Days', apiPreset: 'last_28d' },
  { value: 'last_30d', label: 'Last 30 Days', apiPreset: 'last_30d' },
  { value: 'last_90d', label: 'Last 90 Days', apiPreset: 'last_90d' },
  { value: 'custom', label: 'Custom Range', apiPreset: 'last_7d' },
];

/** @deprecated UI-only alias — maps to Meta-supported last_14d */
export const LEGACY_DATE_PRESET_ALIASES: Record<string, ApiDatePreset> = {
  last_15d: 'last_14d',
};

export function normalizeApiDatePreset(preset: string): ApiDatePreset {
  if (LEGACY_DATE_PRESET_ALIASES[preset]) return LEGACY_DATE_PRESET_ALIASES[preset];
  const found = DATE_PRESETS.find((p) => p.value === preset);
  if (found && found.value !== 'custom') return found.apiPreset;
  const apiValues = new Set(DATE_PRESETS.map((p) => p.apiPreset));
  if (apiValues.has(preset as ApiDatePreset)) return preset as ApiDatePreset;
  return 'last_7d';
}

export type DateFilterValue =
  | { mode: 'preset'; preset: ApiDatePreset }
  | { mode: 'custom'; since: string; until: string };

export function toDateFilterQuery(filter: DateFilterValue): Record<string, string> {
  if (filter.mode === 'custom') {
    return { since: filter.since, until: filter.until };
  }
  return { datePreset: filter.preset };
}

export function presetToApiPreset(preset: DatePreset | string): ApiDatePreset {
  return normalizeApiDatePreset(preset);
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
        linkClicks?: number;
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

/** Safe integer display — handles undefined/null from cached API payloads. */
export function formatCount(n?: number | null): string {
  const value = typeof n === 'number' && Number.isFinite(n) ? n : 0;
  return value.toLocaleString();
}

export function formatPercent(n?: number | null, digits = 2): string {
  const value = typeof n === 'number' && Number.isFinite(n) ? n : 0;
  return `${value.toFixed(digits)}%`;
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

/** Shorter currency for dense grids and chart axes (avoids clipping). */
export function formatSpendCompact(n: number, currency = 'USD'): string {
  try {
    if (n >= 1_000_000) {
      return new Intl.NumberFormat(undefined, {
        style: 'currency',
        currency,
        notation: 'compact',
        maximumFractionDigits: 1,
      }).format(n);
    }
    if (n >= 10_000) {
      return new Intl.NumberFormat(undefined, {
        style: 'currency',
        currency,
        maximumFractionDigits: 0,
      }).format(n);
    }
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency,
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    }).format(n);
  } catch {
    return `${currency} ${formatCompact(n)}`;
  }
}

export function formatChartAxisValue(
  value: number,
  kind: 'currency' | 'number',
  currency = 'USD',
): string {
  if (kind === 'currency') return formatSpendCompact(value, currency);
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 10_000) return `${(value / 1_000).toFixed(1)}K`;
  return String(Math.round(value));
}
