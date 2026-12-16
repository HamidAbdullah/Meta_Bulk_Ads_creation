/** AdPilot Phase 1 shared types and health helpers (PDD §§5–7). */

export type HealthState = 'healthy' | 'needs_attention' | 'broken';

export type RecommendationType = 'scale' | 'pause' | 'refresh' | 'fix';

export type RecommendationStatus =
  | 'pending'
  | 'approved'
  | 'dismissed'
  | 'executed'
  | 'rolled_back'
  | 'failed';

export type PulseRelevance = 'affects_you' | 'worth_watching' | 'low';

export type CreativeAngle =
  | 'problem_solution'
  | 'social_proof'
  | 'offer_led'
  | 'brand_story'
  | 'ugc_testimonial'
  | 'unknown';

export type CreativeFormat = 'image' | 'video' | 'carousel' | 'unknown';

export interface EvidenceRowData {
  id: string;
  title: string;
  evidence: string;
  actionLabel: string;
  actionHref?: string;
  severity: HealthState;
  source?: 'watchdog' | 'tracking' | 'creative' | 'audience' | 'pacing' | 'diagnosis' | 'pulse';
}

export interface RecommendationCardData {
  id: string;
  type: RecommendationType;
  title: string;
  summary: string;
  evidence: string;
  why: string;
  change: string;
  riskLevel: 'low' | 'medium' | 'high';
  riskNotes: string;
  reversible: boolean;
  resetsLearning: boolean;
  estimatedMonthlyImpactUsd: number | null;
  status: RecommendationStatus;
  campaignMetaId?: string | null;
  createdAt: string;
  executedAt?: string | null;
  outcomeSummary?: string | null;
  outcomePositive?: boolean | null;
}

export interface HomeKpiCard {
  key: 'spend' | 'blended_roas' | 'net_profit' | 'cpa' | 'aov';
  label: string;
  value: number | null;
  formatted: string;
  /** Percent change vs prior period; null if unavailable */
  trendPct: number | null;
  /** green above target / red below when target known */
  vsTarget: 'above' | 'below' | 'neutral' | null;
  maturing?: boolean;
}

export interface AccountHealthScore {
  score: number;
  state: HealthState;
  components: {
    tracking: HealthState;
    creativeFatigue: HealthState;
    audienceOverlap: HealthState;
    budgetPacing: HealthState;
    policyStanding: HealthState;
  };
  drivers: string[];
}

export interface EconomicsConfig {
  marginPercent: number | null;
  cogsMode: 'margin_percent' | 'unit_cogs' | null;
  breakevenRoas: number | null;
  targetCpa: number | null;
  currency: string;
}

/** Learning-phase safe daily budget change (±20%). */
export const LEARNING_PHASE_BUDGET_SAFE_PCT = 20;

export function isLearningSafeBudgetChange(
  currentDailyBudget: number,
  proposedDailyBudget: number,
  safePct: number = LEARNING_PHASE_BUDGET_SAFE_PCT,
): boolean {
  if (currentDailyBudget <= 0) return false;
  const delta = Math.abs(proposedDailyBudget - currentDailyBudget) / currentDailyBudget;
  return delta <= safePct / 100;
}

export function healthStateFromScore(score: number): HealthState {
  if (score >= 75) return 'healthy';
  if (score >= 45) return 'needs_attention';
  return 'broken';
}

/**
 * Creative fatigue three-state model (PDD §6.4).
 * Uses creative-own baseline deltas when provided; otherwise absolute heuristics.
 */
export function computeCreativeHealth(input: {
  ctr: number;
  baselineCtr?: number | null;
  frequency: number;
  cpa?: number | null;
  baselineCpa?: number | null;
  daysLive: number;
}): HealthState {
  const { ctr, frequency, daysLive } = input;
  const baselineCtr = input.baselineCtr ?? null;
  const cpa = input.cpa ?? null;
  const baselineCpa = input.baselineCpa ?? null;

  const ctrDecay =
    baselineCtr != null && baselineCtr > 0 ? (baselineCtr - ctr) / baselineCtr : null;
  const cpaDrift =
    baselineCpa != null && baselineCpa > 0 && cpa != null ? (cpa - baselineCpa) / baselineCpa : null;

  const fatigued =
    (ctrDecay != null && ctrDecay >= 0.4 && frequency >= 2.5) ||
    (ctr < 1 && frequency > 2.5 && daysLive >= 14) ||
    (cpaDrift != null && cpaDrift >= 0.35 && frequency >= 2.2);

  if (fatigued) return 'broken';

  const fatiguing =
    (ctrDecay != null && ctrDecay >= 0.2 && frequency >= 1.8) ||
    (ctr < 1.5 && frequency > 2 && daysLive >= 10) ||
    (cpaDrift != null && cpaDrift >= 0.15);

  if (fatiguing) return 'needs_attention';
  return 'healthy';
}

export function healthLabel(state: HealthState): string {
  switch (state) {
    case 'healthy':
      return 'Healthy';
    case 'needs_attention':
      return 'Needs attention';
    case 'broken':
      return 'Broken';
  }
}

export function creativeHealthLabel(state: HealthState): string {
  switch (state) {
    case 'healthy':
      return 'Healthy';
    case 'needs_attention':
      return 'Fatiguing';
    case 'broken':
      return 'Fatigued';
  }
}

/** Hook rate = 3s video views ÷ impressions (PDD §6.4). */
export function hookRate(videoViews3s: number, impressions: number): number | null {
  if (impressions <= 0) return null;
  return (videoViews3s / impressions) * 100;
}

/** Hold rate = 15s views ÷ 3s views. */
export function holdRate(videoViews15s: number, videoViews3s: number): number | null {
  if (videoViews3s <= 0) return null;
  return (videoViews15s / videoViews3s) * 100;
}

export function compositeHealthScore(components: AccountHealthScore['components']): number {
  const weight: Record<HealthState, number> = {
    healthy: 100,
    needs_attention: 55,
    broken: 15,
  };
  const values = Object.values(components).map((s) => weight[s]);
  return Math.round(values.reduce((a, b) => a + b, 0) / values.length);
}

/** PDD §6.3 / §7.2 — Audience Intelligence KPI row (Overall or per segment). */
export interface AudienceKpiSet {
  impressions: number;
  reach: number;
  frequency: number;
  cpm: number;
  clicks: number;
  ctr: number;
  cpc: number;
  landingPageViews: number | null;
  purchases: number | null;
  conversionRate: number | null;
  /** CAC for new-customer segment; CPA for existing / overall. */
  cacOrCpa: number | null;
  cacOrCpaLabel: 'CAC' | 'CPA';
  purchaseValue: number | null;
  roas: number | null;
  aov: number | null;
  spend: number;
  revenueShare: number | null;
}

export interface AudienceInsightBar {
  summary: string;
  href?: string;
  hrefLabel?: string;
}

export interface AudienceSegmentComparison {
  segment: 'new' | 'existing' | 'unmatched' | 'overall';
  label: string;
  kpis: AudienceKpiSet;
  /** Inline judgment hints keyed by metric name */
  judgments: Record<string, HealthState>;
}

export interface AudienceByEntityRow {
  id: string;
  name: string;
  entityType: 'campaign' | 'adset' | 'audience';
  spend: number;
  impressions: number;
  reach: number;
  frequency: number;
  ctr: number;
  cpm: number;
  cpc: number;
  purchases: number | null;
  purchaseValue: number | null;
  roas: number | null;
  /** Placeholder until store matching classifies purchases */
  newCustomerShare: number | null;
  overlapRisk: HealthState | null;
}

export interface AudienceOverlapPair {
  id: string;
  leftName: string;
  rightName: string;
  evidence: string;
  severity: HealthState;
  actionLabel: string;
  actionHref: string;
}

export interface AudiencesModuleResponse {
  available: boolean;
  message?: string;
  storeConnected: boolean;
  storeMatchingReady: boolean;
  currency: string;
  datePreset: string;
  overall: {
    kpis: AudienceKpiSet;
    insight: AudienceInsightBar | null;
  } | null;
  newVsExisting: {
    composites: {
      newCustomerPurchaseShare: number | null;
      blendedRoas: number | null;
      ltvCac60d: number | null;
    };
    segments: AudienceSegmentComparison[];
    insight: AudienceInsightBar | null;
  } | null;
  byAudience: {
    rows: AudienceByEntityRow[];
    overlaps: AudienceOverlapPair[];
    insight: AudienceInsightBar | null;
  } | null;
}

/** PDD §6.4 Creative Intelligence card. */
export interface CreativeIntelCard {
  id: string;
  name: string;
  thumbnailUrl: string | null;
  health: HealthState;
  format: CreativeFormat;
  angle: CreativeAngle;
  daysLive: number | null;
  roas: number | null;
  spend: number;
  hookRate: number | null;
  holdRate: number | null;
  ctr: number;
  frequency: number;
  campaignName?: string | null;
}

export interface CompetitorAdCard {
  id: string;
  pageId: string;
  pageName: string;
  name: string;
  thumbnailUrl: string | null;
  daysRunning: number | null;
  variantCount: number | null;
  angle: CreativeAngle;
  format: CreativeFormat;
}

export interface CreativesModuleResponse {
  available: boolean;
  message?: string;
  currency: string;
  datePreset: string;
  summary: {
    healthy: number;
    fatiguing: number;
    fatigued: number;
    avgLifespanDays: number | null;
  };
  creatives: CreativeIntelCard[];
  byAngle: { angle: CreativeAngle; count: number; avgRoas: number | null; avgSpend: number }[];
  byFormat: { format: CreativeFormat; count: number; avgRoas: number | null; avgSpend: number }[];
  competitors: {
    watchlist: { id: string; pageId: string; pageName: string; pageUrl: string | null }[];
    ads: CompetitorAdCard[];
    insight: AudienceInsightBar | null;
  };
  insight: AudienceInsightBar | null;
}

/** Heuristic angle tag from creative/campaign name until AI classifier is wired. */
export function classifyCreativeAngle(name: string): CreativeAngle {
  const n = name.toLowerCase();
  if (/(testimonial|review|ugc|customer|unboxing)/.test(n)) return 'ugc_testimonial';
  if (/(social proof|as seen|trusted|rating|★|stars)/.test(n)) return 'social_proof';
  if (/(% off|sale|offer|discount|deal|bogo|free shipping)/.test(n)) return 'offer_led';
  if (/(brand|story|mission|about us|founder)/.test(n)) return 'brand_story';
  if (/(problem|solution|before.?after|pain|fix)/.test(n)) return 'problem_solution';
  return 'unknown';
}
