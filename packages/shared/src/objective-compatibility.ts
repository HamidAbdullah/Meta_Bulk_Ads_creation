export interface ObjectiveTargetingContext {
  campaignObjective?: string | null;
  optimizationGoal?: string | null;
  destinationType?: string | null;
}

export interface WebsiteAdCreativeInput {
  cta: string;
  destinationUrl: string;
}

export interface ObjectiveCompatibilityResult {
  compatible: boolean;
  messagingCampaign: boolean;
  message?: string;
  details: string[];
}

/** Campaign objectives that support website traffic creatives (CTA + landing URL). */
export const WEBSITE_COMPATIBLE_CAMPAIGN_OBJECTIVES = new Set([
  'OUTCOME_TRAFFIC',
  'LINK_CLICKS',
  'TRAFFIC',
  'OUTCOME_SALES',
  'CONVERSIONS',
  'SALES',
  'PRODUCT_CATALOG_SALES',
  'OUTCOME_AWARENESS',
  'BRAND_AWARENESS',
  'REACH',
  'AWARENESS',
  'OUTCOME_ENGAGEMENT',
  'ENGAGEMENT',
  'POST_ENGAGEMENT',
  'VIDEO_VIEWS',
  'LEAD_GENERATION',
  'OUTCOME_LEADS',
]);

const MESSAGING_CAMPAIGN_OBJECTIVES = new Set(['MESSAGES', 'OUTCOME_MESSAGES']);

const MESSAGING_OPTIMIZATION_GOALS = new Set([
  'REPLIES',
  'CONVERSATIONS',
  'MESSAGING_APPOINTMENTS',
  'MESSAGING_PURCHASE_CONVERSION',
  'QUALITY_CALL',
]);

const MESSAGING_DESTINATION_TYPES = new Set([
  'MESSENGER',
  'INSTAGRAM_DIRECT',
  'WHATSAPP',
  'MESSAGING_MESSENGER_WHATSAPP',
  'MESSAGING_INSTAGRAM_DIRECT_MESSENGER',
]);

const WEBSITE_TRAFFIC_CTAS = new Set([
  'LEARN_MORE',
  'SHOP_NOW',
  'SIGN_UP',
  'BOOK_TRAVEL',
  'CONTACT_US',
  'DOWNLOAD',
  'GET_OFFER',
  'GET_QUOTE',
  'SUBSCRIBE',
  'APPLY_NOW',
  'SEE_MENU',
  'WATCH_MORE',
]);

export function isHttpWebsiteUrl(url: string): boolean {
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function isMessagingTargeting(ctx: ObjectiveTargetingContext): boolean {
  const objective = ctx.campaignObjective?.trim().toUpperCase();
  if (objective && MESSAGING_CAMPAIGN_OBJECTIVES.has(objective)) return true;

  const optimizationGoal = ctx.optimizationGoal?.trim().toUpperCase();
  if (optimizationGoal && MESSAGING_OPTIMIZATION_GOALS.has(optimizationGoal)) return true;

  const destinationType = ctx.destinationType?.trim().toUpperCase();
  if (destinationType && MESSAGING_DESTINATION_TYPES.has(destinationType)) return true;

  if (objective === 'LEAD_GENERATION' || objective === 'OUTCOME_LEADS') {
    if (destinationType && MESSAGING_DESTINATION_TYPES.has(destinationType)) return true;
    if (optimizationGoal && MESSAGING_OPTIMIZATION_GOALS.has(optimizationGoal)) return true;
  }

  return false;
}

export function isWebsiteTrafficCreative(creative: WebsiteAdCreativeInput): boolean {
  const cta = creative.cta.trim().toUpperCase();
  if (WEBSITE_TRAFFIC_CTAS.has(cta)) return true;
  return isHttpWebsiteUrl(creative.destinationUrl);
}

export function validateWebsiteTrafficAdCompatibility(
  ctx: ObjectiveTargetingContext,
  creative: WebsiteAdCreativeInput,
): ObjectiveCompatibilityResult {
  const details: string[] = [];
  if (ctx.campaignObjective) details.push(`Campaign objective: ${ctx.campaignObjective}`);
  if (ctx.optimizationGoal) details.push(`Ad set optimization: ${ctx.optimizationGoal}`);
  if (ctx.destinationType) details.push(`Ad set destination: ${ctx.destinationType}`);

  const messagingCampaign = isMessagingTargeting(ctx);
  const websiteCreative = isWebsiteTrafficCreative(creative);

  if (messagingCampaign && websiteCreative) {
    details.push(`Creative CTA: ${creative.cta.trim().toUpperCase()}`);
    if (isHttpWebsiteUrl(creative.destinationUrl)) {
      details.push(`Destination URL: ${creative.destinationUrl.trim()}`);
    }
    return {
      compatible: false,
      messagingCampaign: true,
      message:
        'This campaign uses Messenger optimization and cannot be used with website traffic ads.',
      details,
    };
  }

  const objective = ctx.campaignObjective?.trim().toUpperCase();
  if (
    objective &&
    !WEBSITE_COMPATIBLE_CAMPAIGN_OBJECTIVES.has(objective) &&
    !MESSAGING_CAMPAIGN_OBJECTIVES.has(objective)
  ) {
    return {
      compatible: false,
      messagingCampaign: false,
      message: `Campaign objective "${ctx.campaignObjective}" is not supported for website traffic ads. Use Traffic, Sales, Awareness, or Engagement campaigns.`,
      details,
    };
  }

  return { compatible: true, messagingCampaign: false, details };
}
