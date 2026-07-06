import { Injectable } from '@nestjs/common';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import type { MetaInsightsDatePreset, MetaInsightsTimeRange } from '../meta/meta-api.service';
import { MetricsService } from '../metrics/metrics.service';
import { AiRecommendationService } from './ai/ai-recommendation.service';
import type { AiInsightItem } from './ai/ai-provider.interface';

export type CreativeCategory =
  | 'winning'
  | 'scaling'
  | 'stable'
  | 'fatigued'
  | 'underperforming';

function classifyCampaign(c: {
  ctr: number;
  spend: number;
  clicks: number;
  frequency?: number;
}): CreativeCategory {
  const freq = c.frequency ?? 0;
  if (c.ctr >= 2.5 && c.clicks >= 30) return 'winning';
  if (c.ctr >= 1.8 && c.spend > 0) return 'scaling';
  if (c.ctr < 1 && freq > 2.5) return 'fatigued';
  if (c.ctr < 0.8 && c.spend > 10) return 'underperforming';
  return 'stable';
}

@Injectable()
export class IntelligenceService {
  constructor(
    private metrics: MetricsService,
    private ai: AiRecommendationService,
  ) {}

  async getBriefing(
    user: AuthUser,
    metaAccountId?: string,
    datePreset: MetaInsightsDatePreset = 'last_7d',
    timeRange?: MetaInsightsTimeRange,
  ) {
    const insights = await this.metrics.getAdInsights(user, metaAccountId, datePreset, timeRange);
    if (!insights.available) {
      return {
        available: false as const,
        reason: insights.reason,
        message: insights.message,
        fix: 'fix' in insights ? insights.fix : undefined,
        provider: this.ai.getActiveProviderName(),
        items: [] as AiInsightItem[],
      };
    }

    const { items, provider } = await this.ai.generateInsights({
      accountName: insights.metaAccountName ?? 'Ad account',
      datePreset,
      summary: insights.summary,
      campaigns: insights.campaigns,
      pageInsights: insights.pageInsights?.summary ?? null,
    });

    return {
      available: true as const,
      metaAccountId: insights.metaAccountId,
      metaAccountName: insights.metaAccountName,
      datePreset,
      currency: insights.currency,
      provider,
      items,
      generatedAt: new Date().toISOString(),
    };
  }

  async getGrowthHub(
    user: AuthUser,
    metaAccountId?: string,
    datePreset: MetaInsightsDatePreset = 'last_7d',
    timeRange?: MetaInsightsTimeRange,
  ) {
    const insights = await this.metrics.getAdInsights(user, metaAccountId, datePreset, timeRange);
    if (!insights.available) {
      return {
        ...insights,
        provider: this.ai.getActiveProviderName(),
      };
    }

    const { summary, campaigns, daily, currency } = insights;
    const spend = summary.spend;
    const purchases = 0;
    const revenue = 0;
    const roas = spend > 0 && revenue > 0 ? revenue / spend : 0;
    const mer = revenue > 0 && spend > 0 ? revenue / spend : 0;
    const cpp = purchases > 0 ? spend / purchases : 0;
    const aov = purchases > 0 ? revenue / purchases : 0;

    const { items } = await this.ai.generateInsights({
      accountName: insights.metaAccountName ?? 'Ad account',
      datePreset,
      summary,
      campaigns,
      pageInsights: insights.pageInsights?.summary ?? null,
    });

    const whatHappened = items.slice(0, 2).map((i) => i.title).join(' ');
    const whyHappened = items.find((i) => i.impact === 'warning')?.body ?? items[0]?.body ?? '';
    const recommendedActions = items.map((i) => i.action).filter(Boolean) as string[];

    return {
      available: true as const,
      metaAccountId: insights.metaAccountId,
      metaAccountName: insights.metaAccountName,
      datePreset,
      currency,
      metrics: {
        spend,
        revenue,
        roas: Math.round(roas * 100) / 100,
        mer: Math.round(mer * 100) / 100,
        purchases,
        cpp: Math.round(cpp * 100) / 100,
        aov: Math.round(aov * 100) / 100,
        impressions: summary.impressions,
        clicks: summary.clicks,
        ctr: summary.ctr,
        cpc: summary.cpc,
        cpm: summary.cpm,
        reach: summary.reach,
        frequency: summary.frequency,
        linkClicks: summary.inlineLinkClicks ?? 0,
      },
      daily,
      campaigns: campaigns.slice(0, 15),
      analysis: {
        whatHappened,
        whyHappened,
        recommendedActions: recommendedActions.slice(0, 5),
        provider: this.ai.getActiveProviderName(),
      },
      conversionDataAvailable: false,
      conversionNote:
        'Revenue, ROAS, and purchase metrics require Meta Pixel / CAPI conversion data. Connect your pixel to unlock full growth metrics.',
    };
  }

  async getAudienceIntelligence(
    user: AuthUser,
    metaAccountId?: string,
    datePreset: MetaInsightsDatePreset = 'last_7d',
    timeRange?: MetaInsightsTimeRange,
  ) {
    const insights = await this.metrics.getAdInsights(user, metaAccountId, datePreset, timeRange);
    if (!insights.available) {
      return {
        ...insights,
        provider: this.ai.getActiveProviderName(),
      };
    }

    const { summary, pageInsights } = insights;
    const impressions = summary.impressions;
    const clicks = summary.clicks;
    const linkClicks = summary.inlineLinkClicks;
    const engaged = pageInsights?.summary.pageEngagedUsers ?? 0;

    const funnel = [
      { stage: 'Impressions', count: impressions, available: true },
      { stage: 'Social Engagement', count: engaged, available: engaged > 0 },
      { stage: 'Link Clicks', count: linkClicks, available: linkClicks > 0 },
      { stage: 'Website Visitors', count: 0, available: false, note: 'Requires pixel' },
      { stage: 'Add To Cart', count: 0, available: false, note: 'Requires pixel' },
      { stage: 'Initiate Checkout', count: 0, available: false, note: 'Requires pixel' },
      { stage: 'Customers', count: 0, available: false, note: 'Requires pixel' },
    ];

    const categories = [
      {
        name: 'Cold',
        description: 'Broad reach, low engagement',
        size: Math.max(0, impressions - clicks - engaged),
      },
      { name: 'Warm', description: 'Engaged but not converted', size: engaged + clicks },
      { name: 'Hot', description: 'High-intent clickers', size: linkClicks },
      { name: 'Customers', description: 'Purchasers', size: 0, requiresPixel: true },
    ];

    const agingWindows = ['1', '3', '7', '14', '30', '90', '180'].map((days) => ({
      days: Number(days),
      label: `${days} Day`,
      warmAudience: Math.round(engaged * (Number(days) / 30)),
      hotAudience: Math.round(linkClicks * (Number(days) / 14)),
    }));

    const aiItems = await this.ai.generateInsights({
      accountName: insights.metaAccountName ?? 'Ad account',
      datePreset,
      summary,
      campaigns: insights.campaigns,
      pageInsights: pageInsights?.summary ?? null,
    });

    return {
      available: true as const,
      metaAccountId: insights.metaAccountId,
      metaAccountName: insights.metaAccountName,
      datePreset,
      funnel,
      categories,
      agingWindows,
      demographics: {
        age: { available: false, note: 'Requires Ads Manager breakdown export' },
        gender: { available: false },
        country: { available: false },
        city: { available: false },
        device: { available: false },
        placement: { available: false },
      },
      aiInsights: aiItems.items.filter(
        (i) => i.metric === 'page_engaged_users' || i.id === 'retargeting-pool',
      ),
      provider: aiItems.provider,
    };
  }

  async getCreativeIntelligence(
    user: AuthUser,
    metaAccountId?: string,
    datePreset: MetaInsightsDatePreset = 'last_7d',
    timeRange?: MetaInsightsTimeRange,
  ) {
    const insights = await this.metrics.getAdInsights(user, metaAccountId, datePreset, timeRange);
    if (!insights.available) {
      return {
        ...insights,
        provider: this.ai.getActiveProviderName(),
      };
    }

    const creatives = insights.campaigns.map((c) => {
      const category = classifyCampaign({
        ctr: c.ctr,
        spend: c.spend,
        clicks: c.clicks,
        frequency: insights.summary.frequency,
      });
      const roas = 0;
      return {
        id: c.campaignId,
        name: c.campaignName,
        spend: c.spend,
        ctr: c.ctr,
        cpc: c.cpc,
        cpm: c.cpm,
        revenue: 0,
        purchases: 0,
        roas,
        frequency: insights.summary.frequency,
        impressions: c.impressions,
        clicks: c.clicks,
        category,
        signals: [
          ...(c.ctr < 1.2 ? ['falling_ctr' as const] : []),
          ...(insights.summary.frequency > 3 ? ['rising_frequency' as const] : []),
          ...(c.cpc > insights.summary.cpc * 1.3 ? ['rising_cpa' as const] : []),
        ],
      };
    });

    const byRevenue = [...creatives].sort((a, b) => b.spend - a.spend);
    const byRoas = [...creatives].sort((a, b) => b.roas - a.roas);
    const byCtr = [...creatives].sort((a, b) => b.ctr - a.ctr);

    const leaderboard = {
      topRevenueDriver: byRevenue[0] ?? null,
      topScalingCreative: creatives.find((c) => c.category === 'scaling') ?? byCtr[0] ?? null,
      mostFatigued: creatives.find((c) => c.category === 'fatigued') ?? null,
    };

    const grouped = {
      winning: creatives.filter((c) => c.category === 'winning'),
      scaling: creatives.filter((c) => c.category === 'scaling'),
      stable: creatives.filter((c) => c.category === 'stable'),
      fatigued: creatives.filter((c) => c.category === 'fatigued'),
      underperforming: creatives.filter((c) => c.category === 'underperforming'),
    };

    return {
      available: true as const,
      metaAccountId: insights.metaAccountId,
      metaAccountName: insights.metaAccountName,
      datePreset,
      currency: insights.currency,
      summary: insights.summary,
      creatives,
      grouped,
      leaderboard,
      rankings: {
        byRevenue: byRevenue.slice(0, 10),
        byPurchases: byRevenue.slice(0, 10),
        byRoas: byRoas.slice(0, 10),
        byCtr: byCtr.slice(0, 10),
      },
      note: 'Campaign-level proxy until ad/creative-level insights are synced.',
    };
  }
}
