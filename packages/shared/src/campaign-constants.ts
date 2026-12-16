/** UI campaign objectives → Meta API objective values */
export const CAMPAIGN_OBJECTIVES = {
  AWARENESS: { label: 'Awareness', meta: 'OUTCOME_AWARENESS' },
  TRAFFIC: { label: 'Traffic', meta: 'OUTCOME_TRAFFIC' },
  ENGAGEMENT: { label: 'Engagement', meta: 'OUTCOME_ENGAGEMENT' },
  LEADS: { label: 'Leads', meta: 'OUTCOME_LEADS' },
  SALES: { label: 'Sales', meta: 'OUTCOME_SALES' },
} as const;

export type CampaignObjectiveKey = keyof typeof CAMPAIGN_OBJECTIVES;

export const BUYING_TYPES = ['AUCTION'] as const;

export const BUDGET_STRATEGIES = {
  CBO: { label: 'Campaign Budget Optimization (CBO)', meta: 'CBO' },
  ABO: { label: 'Ad Set Budget Optimization (ABO)', meta: 'ABO' },
} as const;

/** Meta `is_adset_budget_sharing_enabled` — required when using ABO (no campaign budget) */
export const ADSET_BUDGET_SHARING_OPTIONS = [
  {
    value: false,
    label: 'Off',
    description: 'Each ad set uses only its own budget (recommended default).',
  },
  {
    value: true,
    label: 'On',
    description:
      'Ad sets can share up to 20% of their budget with other ad sets to improve overall performance.',
  },
] as const;

export const SPECIAL_AD_CATEGORIES = [
  { value: 'NONE', label: 'None', meta: [] as string[] },
  { value: 'HOUSING', label: 'Housing', meta: ['HOUSING'] },
  { value: 'EMPLOYMENT', label: 'Employment', meta: ['EMPLOYMENT'] },
  { value: 'CREDIT', label: 'Credit', meta: ['CREDIT'] },
] as const;

export const CAMPAIGN_STATUS_OPTIONS = [
  { value: 'PAUSED', label: 'Draft / Paused', meta: 'PAUSED' },
  { value: 'ACTIVE', label: 'Active', meta: 'ACTIVE' },
] as const;

export const BUDGET_TYPES = ['DAILY', 'LIFETIME'] as const;

export const CONVERSION_LOCATIONS = [
  { value: 'WEBSITE', label: 'Website', optimizationGoal: 'LINK_CLICKS', destinationType: 'WEBSITE' },
  { value: 'APP', label: 'App', optimizationGoal: 'APP_INSTALLS', destinationType: 'APP' },
  { value: 'MESSENGER', label: 'Messenger', optimizationGoal: 'CONVERSATIONS', destinationType: 'MESSENGER' },
  { value: 'CALLS', label: 'Calls', optimizationGoal: 'QUALITY_CALL', destinationType: 'PHONE_CALL' },
  { value: 'WEBSITE_AND_CALLS', label: 'Website + Calls', optimizationGoal: 'LINK_CLICKS', destinationType: 'WEBSITE' },
] as const;

export const CTA_OPTIONS = [
  'LEARN_MORE',
  'SHOP_NOW',
  'SIGN_UP',
  'DOWNLOAD',
  'CONTACT_US',
  'GET_OFFER',
  'SUBSCRIBE',
] as const;

export const CONVERSION_EVENTS = [
  'PURCHASE',
  'ADD_TO_CART',
  'INITIATED_CHECKOUT',
  'LEAD',
  'COMPLETE_REGISTRATION',
  'VIEW_CONTENT',
] as const;

/** UI / form values → Meta `custom_event_type` on promoted_object */
export const META_CUSTOM_EVENT_TYPES: Record<string, string> = {
  PURCHASE: 'PURCHASE',
  ADD_TO_CART: 'ADD_TO_CART',
  INITIATED_CHECKOUT: 'INITIATE_CHECKOUT',
  LEAD: 'LEAD',
  COMPLETE_REGISTRATION: 'COMPLETE_REGISTRATION',
  VIEW_CONTENT: 'VIEW_CONTENT',
};

export const PLACEMENT_OPTIONS = [
  { id: 'facebook_feed', label: 'Facebook Feed', platforms: ['facebook'], positions: ['feed'] },
  { id: 'instagram_feed', label: 'Instagram Feed', platforms: ['instagram'], positions: ['stream'] },
  { id: 'stories', label: 'Stories', platforms: ['facebook', 'instagram'], positions: ['story'] },
  { id: 'reels', label: 'Reels', platforms: ['facebook', 'instagram'], positions: ['reels'] },
  { id: 'marketplace', label: 'Marketplace', platforms: ['facebook'], positions: ['marketplace'] },
  { id: 'search', label: 'Search', platforms: ['facebook'], positions: ['search'] },
  { id: 'messenger', label: 'Messenger', platforms: ['messenger'], positions: ['messenger_home'] },
] as const;

export function mapObjectiveToMeta(key: CampaignObjectiveKey): string {
  return CAMPAIGN_OBJECTIVES[key].meta;
}

export type ConversionLocationValue = (typeof CONVERSION_LOCATIONS)[number]['value'];

/** Build Meta ad set fields compatible with OUTCOME (ODAX) campaigns */
export function resolveAdSetMetaParams(input: {
  campaignObjective?: string | null;
  conversionLocation: ConversionLocationValue;
  pixelId?: string;
  conversionEvent?: string;
}): {
  optimizationGoal: string;
  billingEvent: string;
  destinationType?: string;
  promotedObject?: { pixel_id: string; custom_event_type: string };
} {
  const loc = CONVERSION_LOCATIONS.find((c) => c.value === input.conversionLocation);
  if (!loc) {
    throw new Error(`Unknown conversion location: ${input.conversionLocation}`);
  }

  const objective = input.campaignObjective ?? 'OUTCOME_TRAFFIC';
  const isOutcome = objective.startsWith('OUTCOME_');
  const hasPixel = Boolean(input.pixelId?.trim() && input.conversionEvent?.trim());

  let optimizationGoal: string = loc.optimizationGoal;
  const destinationType: string | undefined = isOutcome ? undefined : loc.destinationType;

  let promotedObject: { pixel_id: string; custom_event_type: string } | undefined;
  if (hasPixel) {
    promotedObject = {
      pixel_id: input.pixelId!.trim(),
      custom_event_type:
        META_CUSTOM_EVENT_TYPES[input.conversionEvent!] ?? input.conversionEvent!.trim(),
    };
  }

  if (isOutcome) {
    if (hasPixel && (loc.value === 'WEBSITE' || loc.value === 'WEBSITE_AND_CALLS')) {
      optimizationGoal =
        objective === 'OUTCOME_SALES' || objective === 'OUTCOME_LEADS'
          ? 'OFFSITE_CONVERSIONS'
          : 'OFFSITE_CONVERSIONS';
    } else if (loc.value === 'WEBSITE' || loc.value === 'WEBSITE_AND_CALLS') {
      if (objective === 'OUTCOME_TRAFFIC') optimizationGoal = 'LINK_CLICKS';
      else if (objective === 'OUTCOME_SALES') optimizationGoal = 'LINK_CLICKS';
      else if (objective === 'OUTCOME_LEADS') {
        optimizationGoal = hasPixel ? 'OFFSITE_CONVERSIONS' : 'LINK_CLICKS';
      }
      else if (objective === 'OUTCOME_AWARENESS') optimizationGoal = 'REACH';
      else if (objective === 'OUTCOME_ENGAGEMENT') optimizationGoal = 'POST_ENGAGEMENT';
    } else if (loc.value === 'MESSENGER') {
      optimizationGoal = 'CONVERSATIONS';
    } else if (loc.value === 'APP') {
      optimizationGoal = 'APP_INSTALLS';
    } else if (loc.value === 'CALLS') {
      optimizationGoal = 'QUALITY_CALL';
    }
  } else if (hasPixel && loc.value === 'WEBSITE') {
    optimizationGoal = 'OFFSITE_CONVERSIONS';
  }

  return {
    optimizationGoal,
    billingEvent: 'IMPRESSIONS',
    destinationType,
    promotedObject,
  };
}
