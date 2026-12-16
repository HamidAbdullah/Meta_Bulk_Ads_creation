import { Injectable } from '@nestjs/common';
import type {
  AudienceByEntityRow,
  AudienceInsightBar,
  AudienceKpiSet,
  AudienceOverlapPair,
  AudienceSegmentComparison,
  AudiencesModuleResponse,
  HealthState,
} from '@bulk-ads/shared';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../prisma/prisma.service';
import { MetricsService } from '../metrics/metrics.service';
import type { MetaInsightsDatePreset, MetaInsightsTimeRange } from '../meta/meta-api.service';

function emptyKpis(spend = 0): AudienceKpiSet {
  return {
    impressions: 0,
    reach: 0,
    frequency: 0,
    cpm: 0,
    clicks: 0,
    ctr: 0,
    cpc: 0,
    landingPageViews: null,
    purchases: null,
    conversionRate: null,
    cacOrCpa: null,
    cacOrCpaLabel: 'CPA',
    purchaseValue: null,
    roas: null,
    aov: null,
    spend,
    revenueShare: null,
  };
}

function buildKpis(input: {
  spend: number;
  impressions: number;
  reach: number;
  frequency: number;
  clicks: number;
  ctr?: number;
  cpc?: number;
  cpm?: number;
  purchases?: number | null;
  purchaseValue?: number | null;
  landingPageViews?: number | null;
  cacOrCpaLabel?: 'CAC' | 'CPA';
  revenueShare?: number | null;
}): AudienceKpiSet {
  const {
    spend,
    impressions,
    reach,
    frequency,
    clicks,
    purchases = null,
    purchaseValue = null,
    landingPageViews = null,
  } = input;
  const ctr = input.ctr ?? (impressions > 0 ? (clicks / impressions) * 100 : 0);
  const cpc = input.cpc ?? (clicks > 0 ? spend / clicks : 0);
  const cpm = input.cpm ?? (impressions > 0 ? (spend / impressions) * 1000 : 0);
  const cacOrCpa = purchases != null && purchases > 0 ? spend / purchases : null;
  const roas = spend > 0 && purchaseValue != null && purchaseValue > 0 ? purchaseValue / spend : null;
  const aov =
    purchases != null && purchases > 0 && purchaseValue != null ? purchaseValue / purchases : null;
  const conversionRate =
    clicks > 0 && purchases != null ? (purchases / clicks) * 100 : null;

  return {
    impressions: Math.round(impressions),
    reach: Math.round(reach),
    frequency: Math.round(frequency * 100) / 100,
    cpm: Math.round(cpm * 100) / 100,
    clicks: Math.round(clicks),
    ctr: Math.round(ctr * 100) / 100,
    cpc: Math.round(cpc * 100) / 100,
    landingPageViews,
    purchases,
    conversionRate: conversionRate != null ? Math.round(conversionRate * 100) / 100 : null,
    cacOrCpa: cacOrCpa != null ? Math.round(cacOrCpa * 100) / 100 : null,
    cacOrCpaLabel: input.cacOrCpaLabel ?? 'CPA',
    purchaseValue,
    roas: roas != null ? Math.round(roas * 100) / 100 : null,
    aov: aov != null ? Math.round(aov * 100) / 100 : null,
    spend: Math.round(spend * 100) / 100,
    revenueShare: input.revenueShare ?? null,
  };
}

/** Segment-aware frequency judgment (PDD §7.4). */
function frequencyJudgment(frequency: number, kind: 'prospecting' | 'retargeting' | 'unknown'): HealthState {
  if (kind === 'retargeting') {
    if (frequency >= 4.5) return 'broken';
    if (frequency >= 3) return 'needs_attention';
    return 'healthy';
  }
  if (kind === 'prospecting') {
    if (frequency >= 2.5) return 'broken';
    if (frequency >= 1.8) return 'needs_attention';
    return 'healthy';
  }
  if (frequency >= 3.5) return 'broken';
  if (frequency >= 2.2) return 'needs_attention';
  return 'healthy';
}

function inferAudienceKind(name: string): 'prospecting' | 'retargeting' | 'unknown' {
  const n = name.toLowerCase();
  if (/(retarget|remarket|cart|purchase|engag|warm|customer)/.test(n)) return 'retargeting';
  if (/(prospect|cold|lal|lookalike|interest|broad)/.test(n)) return 'prospecting';
  return 'unknown';
}

@Injectable()
export class AdpilotAudiencesService {
  constructor(
    private prisma: PrismaService,
    private metrics: MetricsService,
  ) {}

  async getAudiences(
    user: AuthUser,
    metaAccountId?: string,
    datePreset: MetaInsightsDatePreset = 'last_7d',
    timeRange?: MetaInsightsTimeRange,
  ): Promise<AudiencesModuleResponse> {
    const store = await this.prisma.storeConnection.findFirst({
      where: { organizationId: user.orgId, status: 'connected' },
    });
    const storeConnected = Boolean(store);
    // Matching is "ready" once a store is connected — classified rows appear after order sync.
    // Until orders land, Meta purchases sit in Unmatched so Overall totals still reconcile (PDD §5).
    const storeMatchingReady = storeConnected;

    const insights = await this.metrics.getAdInsights(user, metaAccountId, datePreset, timeRange);
    if (!insights.available) {
      return {
        available: false,
        message: insights.message,
        storeConnected,
        storeMatchingReady,
        currency: 'USD',
        datePreset,
        overall: null,
        newVsExisting: null,
        byAudience: null,
      };
    }

    const summary = insights.summary as {
      spend: number;
      impressions: number;
      reach: number;
      frequency: number;
      clicks: number;
      ctr: number;
      cpc: number;
      cpm: number;
      purchases?: number;
      purchaseValue?: number;
      inlineLinkClicks?: number;
    };
    const currency = insights.currency ?? 'USD';
    const overallKpis = buildKpis({
      spend: summary.spend ?? 0,
      impressions: summary.impressions ?? 0,
      reach: summary.reach ?? 0,
      frequency: summary.frequency ?? 0,
      clicks: summary.clicks ?? 0,
      ctr: summary.ctr,
      cpc: summary.cpc,
      cpm: summary.cpm,
      purchases: summary.purchases ?? null,
      purchaseValue: summary.purchaseValue ?? null,
      landingPageViews: summary.inlineLinkClicks ?? null,
      cacOrCpaLabel: 'CPA',
      revenueShare: 1,
    });

    const campaigns = insights.campaigns ?? [];
    const adSets = (
      insights as {
        adSets?: Array<{
          adSetId: string;
          adSetName: string;
          campaignId: string;
          campaignName: string;
          spend: number;
          impressions: number;
          reach: number;
          frequency: number;
          ctr: number;
          cpm: number;
          cpc: number;
          purchases: number;
          purchaseValue: number;
        }>;
      }
    ).adSets ?? [];

    const highCpmAdSet = [...adSets]
      .filter((a) => (a.cpm ?? 0) > (overallKpis.cpm || 1) * 1.25)
      .sort((a, b) => (b.cpm ?? 0) - (a.cpm ?? 0))[0];
    const highCpmCampaign = [...campaigns]
      .filter((c) => (c.cpm ?? 0) > (overallKpis.cpm || 1) * 1.25)
      .sort((a, b) => (b.cpm ?? 0) - (a.cpm ?? 0))[0];
    const highCpmLabel = highCpmAdSet
      ? { name: highCpmAdSet.adSetName, cpm: highCpmAdSet.cpm }
      : highCpmCampaign
        ? { name: highCpmCampaign.campaignName, cpm: highCpmCampaign.cpm }
        : null;

    const overallInsight: AudienceInsightBar | null = highCpmLabel
      ? {
          summary: `CPM pressure is concentrated in “${highCpmLabel.name}” (${highCpmLabel.cpm.toFixed(2)} vs account ${overallKpis.cpm.toFixed(2)}) — see By audience.`,
          href: '/audiences?tab=by-audience',
          hrefLabel: 'Open By audience',
        }
      : overallKpis.frequency >= 2.2
        ? {
            summary: `Account frequency is ${overallKpis.frequency} — check New vs existing once Shopify matching classifies purchases.`,
            href: '/audiences?tab=new-vs-existing',
            hrefLabel: 'Open New vs existing',
          }
        : {
            summary: 'Delivery looks stable for this window. Drill into By audience for ad-set efficiency.',
            href: '/audiences?tab=by-audience',
            hrefLabel: 'Open By audience',
          };

    // Honest split: without store order matches, 100% of Meta-attributed volume is Unmatched.
    const unmatchedKpis = buildKpis({
      spend: overallKpis.spend,
      impressions: overallKpis.impressions,
      reach: overallKpis.reach,
      frequency: overallKpis.frequency,
      clicks: overallKpis.clicks,
      ctr: overallKpis.ctr,
      cpc: overallKpis.cpc,
      cpm: overallKpis.cpm,
      purchases: overallKpis.purchases,
      purchaseValue: overallKpis.purchaseValue,
      landingPageViews: overallKpis.landingPageViews,
      cacOrCpaLabel: 'CPA',
      revenueShare: 1,
    });

    const newSeg = {
      segment: 'new' as const,
      label: 'New customers',
      kpis: buildKpis({
        ...emptyKpis(),
        cacOrCpaLabel: 'CAC',
        revenueShare: 0,
      }),
      judgments: {} as Record<string, HealthState>,
    };
    const existingSeg = {
      segment: 'existing' as const,
      label: 'Existing customers',
      kpis: buildKpis({
        ...emptyKpis(),
        cacOrCpaLabel: 'CPA',
        revenueShare: 0,
      }),
      judgments: {} as Record<string, HealthState>,
    };
    const unmatchedSeg: AudienceSegmentComparison = {
      segment: 'unmatched',
      label: storeMatchingReady
        ? 'Unmatched (awaiting store order match)'
        : 'Unmatched (Meta-attributed, not store-classified)',
      kpis: unmatchedKpis,
      judgments: {
        frequency: frequencyJudgment(unmatchedKpis.frequency, 'unknown'),
      },
    };

    const newVsExistingSegments: AudienceSegmentComparison[] = [
      newSeg,
      existingSeg,
      unmatchedSeg,
    ];

    const newVsInsight: AudienceInsightBar = storeConnected
      ? {
          summary:
            'Shopify is connected. Meta purchases stay in Unmatched until order matching syncs — totals still reconcile to Overall.',
          href: '/settings?tab=integrations',
          hrefLabel: 'Integrations',
        }
      : {
          summary:
            'Connect Shopify to classify Meta-attributed purchases as new vs existing — Meta’s Advantage+ new-customer flag is not used.',
          href: '/settings?tab=integrations',
          hrefLabel: 'Connect store',
        };

    const entitySource =
      adSets.length > 0
        ? adSets.map((a) => ({
            id: a.adSetId || a.adSetName,
            name: a.adSetName,
            entityType: 'adset' as const,
            spend: a.spend ?? 0,
            impressions: a.impressions ?? 0,
            reach: a.reach ?? 0,
            frequency: a.frequency ?? overallKpis.frequency,
            ctr: a.ctr ?? 0,
            cpm: a.cpm ?? 0,
            cpc: a.cpc ?? 0,
            purchases: a.purchases || null,
            purchaseValue: a.purchaseValue || null,
            kind: inferAudienceKind(`${a.adSetName} ${a.campaignName}`),
          }))
        : campaigns.map((c) => ({
            id: c.campaignId || c.campaignName,
            name: c.campaignName,
            entityType: 'campaign' as const,
            spend: c.spend ?? 0,
            impressions: c.impressions ?? 0,
            reach: c.reach ?? 0,
            frequency: (c as { frequency?: number }).frequency ?? overallKpis.frequency,
            ctr: c.ctr ?? 0,
            cpm: c.cpm ?? 0,
            cpc: c.cpc ?? 0,
            purchases: (c as { purchases?: number }).purchases || null,
            purchaseValue: (c as { purchaseValue?: number }).purchaseValue || null,
            kind: inferAudienceKind(c.campaignName),
          }));

    const rows: AudienceByEntityRow[] = entitySource.map((e) => {
      const freqState = frequencyJudgment(e.frequency, e.kind);
      const roas =
        e.spend > 0 && e.purchaseValue != null && e.purchaseValue > 0
          ? Math.round((e.purchaseValue / e.spend) * 100) / 100
          : null;
      return {
        id: e.id,
        name: e.name,
        entityType: e.entityType,
        spend: e.spend,
        impressions: e.impressions,
        reach: e.reach,
        frequency: e.frequency,
        ctr: e.ctr,
        cpm: e.cpm,
        cpc: e.cpc,
        purchases: e.purchases,
        purchaseValue: e.purchaseValue,
        roas,
        newCustomerShare: null,
        overlapRisk: freqState === 'healthy' ? null : freqState,
      };
    });

    const overlaps = this.buildOverlapPairs(entitySource);

    const byInsight: AudienceInsightBar | null =
      overlaps.length > 0
        ? {
            summary: overlaps[0].evidence,
            href: overlaps[0].actionHref,
            hrefLabel: overlaps[0].actionLabel,
          }
        : rows.length > 0
          ? {
              summary: `${rows.length} ${adSets.length > 0 ? 'ad sets' : 'campaigns'} in this window. New-customer share fills in after Shopify order matching.`,
              href: '/audiences?tab=new-vs-existing',
              hrefLabel: 'New vs existing',
            }
          : null;

    return {
      available: true,
      storeConnected,
      storeMatchingReady,
      currency,
      datePreset,
      overall: {
        kpis: overallKpis,
        insight: overallInsight,
      },
      newVsExisting: {
        composites: {
          newCustomerPurchaseShare: null,
          blendedRoas: overallKpis.roas,
          ltvCac60d: null,
        },
        segments: newVsExistingSegments,
        insight: newVsInsight,
      },
      byAudience: {
        rows,
        overlaps,
        insight: byInsight,
      },
    };
  }

  /** Used by Home health score (PDD §6.1 audience overlap component). */
  async assessOverlapHealth(
    user: AuthUser,
    metaAccountId?: string,
    datePreset: MetaInsightsDatePreset = 'last_7d',
  ): Promise<{ state: HealthState; overlapCount: number; topEvidence: string | null }> {
    const data = await this.getAudiences(user, metaAccountId, datePreset);
    if (!data.available || !data.byAudience) {
      return { state: 'needs_attention', overlapCount: 0, topEvidence: null };
    }
    const overlaps = data.byAudience.overlaps;
    const broken = overlaps.some((o) => o.severity === 'broken');
    const attention = overlaps.some((o) => o.severity === 'needs_attention');
    return {
      state: broken ? 'broken' : attention ? 'needs_attention' : 'healthy',
      overlapCount: overlaps.length,
      topEvidence: overlaps[0]?.evidence ?? null,
    };
  }

  private buildOverlapPairs(
    entities: Array<{ id: string; name: string; kind: 'prospecting' | 'retargeting' | 'unknown'; frequency: number }>,
  ): AudienceOverlapPair[] {
    const overlaps: AudienceOverlapPair[] = [];
    const retargeting = entities.filter((e) => e.kind === 'retargeting');
    if (retargeting.length >= 2) {
      const hot = [...retargeting].sort((a, b) => b.frequency - a.frequency);
      const severity: HealthState =
        hot[0].frequency >= 4.5 || hot[1].frequency >= 4 ? 'broken' : 'needs_attention';
      overlaps.push({
        id: `overlap-${hot[0].id}-${hot[1].id}`,
        leftName: hot[0].name,
        rightName: hot[1].name,
        evidence: `Two retargeting audiences are active (freq ${hot[0].frequency.toFixed(1)} / ${hot[1].frequency.toFixed(1)}) — likely self-competition in Meta’s auction. Add exclusions or consolidate.`,
        severity,
        actionLabel: 'Open Recommendations',
        actionHref: '/recommendations?type=fix',
      });
    }

    const highFreq = entities.filter((e) => frequencyJudgment(e.frequency, e.kind) !== 'healthy');
    if (overlaps.length === 0 && highFreq.length >= 2) {
      overlaps.push({
        id: `overlap-freq-${highFreq[0].id}`,
        leftName: highFreq[0].name,
        rightName: highFreq[1].name,
        evidence: `Frequency is elevated on multiple audiences — review overlap and refresh creatives before scaling.`,
        severity: 'needs_attention',
        actionLabel: 'Open Creatives',
        actionHref: '/creatives-intel',
      });
    }
    return overlaps;
  }
}
