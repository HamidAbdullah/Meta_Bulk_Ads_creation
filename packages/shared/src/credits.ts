export type BillingPlanId = 'free' | 'starter' | 'pro' | 'agency';

/** Per-action credit costs (unified economy). */
export const CREDIT_COSTS = {
  imageAd: 10,
  videoAd: 15,
  carouselAd: 25,
  carouselExtraCard: 3,
  multiSizeAiBundle: 60,
  aiRecommendationBatch: 15,
  aiRecommendationCard: 3,
  aiCreativeAnalysis: 5,
  aiPerformanceInsights: 10,
  aiBudgetSuggestion: 5,
  aiAudienceSuggestion: 5,
  aiScalingSuggestion: 5,
  aiCopyGeneration: 3,
  aiHeadlineGeneration: 2,
  aiCtaGeneration: 1,
  aiImageAnalysis: 5,
  aiVideoAnalysis: 10,
  aiAudienceInsight: 5,
  aiAudienceOverlap: 8,
  instantAudit: 20,
} as const;

export type CreditCostKey = keyof typeof CREDIT_COSTS;

/** Feature keys used for plan locks. */
export type PlanFeature =
  | 'bulkUpload'
  | 'bulkPublish'
  | 'adpilot'
  | 'adpilotHomeLite'
  | 'recommendations'
  | 'audienceBuilder'
  | 'audienceInsights'
  | 'creativeAnalysis'
  | 'advancedAnalytics'
  | 'automation'
  | 'apiAccess'
  | 'teamMembers'
  | 'whiteLabel'
  | 'shopify'
  | 'slack'
  | 'carouselAds'
  | 'multiSizeAi';

export type PlanEntitlements = {
  monthlyCreditGrant: number;
  maxMetaAdAccounts: number;
  maxTeamSeats: number;
  maxCreativesPerJob: number;
  storageGb: number;
  maxActiveCampaigns: number | null;
  features: Record<PlanFeature, boolean>;
};

const FREE_FEATURES: Record<PlanFeature, boolean> = {
  // Small-job publish only (maxCreativesPerJob). Large bulk + AdPilot stay locked.
  bulkUpload: true,
  bulkPublish: true,
  adpilot: false,
  adpilotHomeLite: false,
  recommendations: false,
  audienceBuilder: false,
  audienceInsights: false,
  creativeAnalysis: false,
  advancedAnalytics: false,
  automation: false,
  apiAccess: false,
  teamMembers: false,
  whiteLabel: false,
  shopify: false,
  slack: false,
  carouselAds: false,
  multiSizeAi: false,
};

const STARTER_FEATURES: Record<PlanFeature, boolean> = {
  ...FREE_FEATURES,
  bulkUpload: true,
  bulkPublish: true,
  adpilotHomeLite: true,
  audienceBuilder: true,
  audienceInsights: true,
  shopify: true,
  carouselAds: true,
};

const PRO_FEATURES: Record<PlanFeature, boolean> = {
  ...STARTER_FEATURES,
  adpilot: true,
  recommendations: true,
  creativeAnalysis: true,
  advancedAnalytics: true,
  automation: true,
  apiAccess: true,
  slack: true,
  multiSizeAi: true,
};

const AGENCY_FEATURES: Record<PlanFeature, boolean> = {
  ...PRO_FEATURES,
  whiteLabel: true,
  teamMembers: true,
};

export const PLAN_ENTITLEMENTS: Record<BillingPlanId, PlanEntitlements> = {
  free: {
    monthlyCreditGrant: 100,
    maxMetaAdAccounts: 1,
    maxTeamSeats: 1,
    maxCreativesPerJob: 10,
    storageGb: 1,
    maxActiveCampaigns: 3,
    features: FREE_FEATURES,
  },
  starter: {
    monthlyCreditGrant: 2_000,
    maxMetaAdAccounts: 3,
    maxTeamSeats: 3,
    maxCreativesPerJob: 100,
    storageGb: 20,
    maxActiveCampaigns: null,
    features: STARTER_FEATURES,
  },
  pro: {
    monthlyCreditGrant: 15_000,
    maxMetaAdAccounts: 10,
    maxTeamSeats: 10,
    maxCreativesPerJob: 1_000,
    storageGb: 100,
    maxActiveCampaigns: null,
    features: PRO_FEATURES,
  },
  agency: {
    monthlyCreditGrant: 100_000,
    maxMetaAdAccounts: 50,
    maxTeamSeats: 50,
    maxCreativesPerJob: 5_000,
    storageGb: 1024,
    maxActiveCampaigns: null,
    features: AGENCY_FEATURES,
  },
};

export function publishCreditCost(mediaType: 'IMAGE' | 'VIDEO' | 'CAROUSEL'): number {
  if (mediaType === 'VIDEO') return CREDIT_COSTS.videoAd;
  if (mediaType === 'CAROUSEL') return CREDIT_COSTS.carouselAd;
  return CREDIT_COSTS.imageAd;
}

export function planHasFeature(plan: BillingPlanId, feature: PlanFeature): boolean {
  return PLAN_ENTITLEMENTS[plan].features[feature] === true;
}

export type CreditWalletSummary = {
  balance: number;
  reserved: number;
  available: number;
  usedThisPeriod: number;
  periodKey: string;
  monthlyGrant: number;
  plan: BillingPlanId;
  nextRenewal: string | null;
  lifetimeUsed: number;
  lifetimeGranted: number;
  lifetimePurchased: number;
  lifetimeRefunded: number;
};

export type CreditTransactionView = {
  id: string;
  date: string;
  type: string;
  action: string;
  description: string;
  amount: number;
  balanceAfter: number;
  reservedAfter: number;
  status: 'completed' | 'pending' | 'failed';
  referenceType: string | null;
  referenceId: string | null;
};

export type CreditUsagePoint = {
  date: string;
  used: number;
  granted: number;
  refunded: number;
};

export type CreditSummaryResponse = CreditWalletSummary & {
  dailyUsage: CreditUsagePoint[];
  monthlyUsage: CreditUsagePoint[];
  topConsumingActions: Array<{ action: string; credits: number }>;
  estimatedRemainingAds: {
    image: number;
    video: number;
  };
};

export type JobCreditStats = {
  estimated: number;
  reserved: number;
  consumed: number;
  refunded: number;
  transactions: CreditTransactionView[];
};

export const CREDIT_COST_TOOLTIPS: Record<string, string> = {
  imageAd: 'Meta image creative creation, validation, and publishing consume platform resources.',
  videoAd: 'Video encode/upload plus Meta creative and ad creation cost more than images.',
  carouselAd: 'Multi-card carousel creatives need extra Meta API work and validation.',
  multiSizeAiBundle: 'AI resize for five placements plus discounted publish for each output.',
  aiRecommendationBatch: 'LLM analysis joined with account metrics to produce today’s action cards.',
  aiRecommendationCard: 'Per-card regeneration uses a lighter LLM pass over evidence.',
  aiCreativeAnalysis: 'Vision/LLM review of creative assets and performance signals.',
  aiPerformanceInsights: 'Broader account-level insight report with a larger context window.',
  aiBudgetSuggestion: 'LLM suggestion based on spend, CPA/ROAS targets, and recent trends.',
  aiAudienceSuggestion: 'LLM audience recommendations from performance and overlap signals.',
  aiScalingSuggestion: 'LLM scaling advice from delivery and efficiency trends.',
  aiCopyGeneration: 'Short-form LLM copy generation for ad text.',
  aiHeadlineGeneration: 'Short LLM pass for headline variants.',
  aiCtaGeneration: 'Minimal LLM cost for CTA variants.',
  aiImageAnalysis: 'Vision model analysis of still creatives.',
  aiVideoAnalysis: 'Longer media and higher token cost than image analysis.',
  aiAudienceInsight: 'LLM narrative refresh for audience KPIs.',
  aiAudienceOverlap: 'Heavier comparison across audience segments.',
  instantAudit: 'One-shot account audit combining metrics pull and LLM summary.',
};
