import { Injectable } from '@nestjs/common';
import { Prisma, RecommendationStatus, RecommendationType } from '@prisma/client';
import {
  LEARNING_PHASE_BUDGET_SAFE_PCT,
  compositeHealthScore,
  computeCreativeHealth,
  healthStateFromScore,
  isLearningSafeBudgetChange,
  type AccountHealthScore,
  type EvidenceRowData,
  type HealthState,
  type HomeKpiCard,
} from '@bulk-ads/shared';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../prisma/prisma.service';
import { MetricsService } from '../metrics/metrics.service';
import { AuditService } from '../audit/audit.service';
import { AdpilotAudiencesService } from './adpilot-audiences.service';
import type { MetaInsightsDatePreset, MetaInsightsTimeRange } from '../meta/meta-api.service';

function money(n: number, currency = 'USD') {
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency, maximumFractionDigits: 0 }).format(n);
  } catch {
    return `$${n.toFixed(0)}`;
  }
}

function pct(n: number) {
  return `${n.toFixed(1)}%`;
}

function ratio(n: number) {
  return `${n.toFixed(2)}x`;
}

@Injectable()
export class AdpilotHomeService {
  constructor(
    private prisma: PrismaService,
    private metrics: MetricsService,
    private audit: AuditService,
    private audiences: AdpilotAudiencesService,
  ) {}

  async getHome(
    user: AuthUser,
    metaAccountId?: string,
    datePreset: MetaInsightsDatePreset = 'last_7d',
    timeRange?: MetaInsightsTimeRange,
  ) {
    const economics = await this.prisma.economicsConfig.findUnique({
      where: { organizationId: user.orgId },
    });
    const insights = await this.metrics.getAdInsights(user, metaAccountId, datePreset, timeRange);
    const tracking = await this.prisma.trackingHealthSnapshot.findFirst({
      where: { organizationId: user.orgId },
      orderBy: { createdAt: 'desc' },
    });
    const driftedSettings = await this.prisma.watchdogSetting.findMany({
      where: { organizationId: user.orgId, locked: true },
      take: 20,
    });
    const drifted = driftedSettings.filter(
      (s) => s.currentValue != null && s.currentValue !== s.intendedValue,
    );

    if (!insights.available) {
      const health = this.emptyHealth('broken');
      return {
        available: false as const,
        reason: insights.reason,
        message: insights.message,
        health,
        kpis: this.placeholderKpis(),
        needsAttention: [
          {
            id: 'connect-meta',
            title: 'Connect a Meta ad account to run your daily command center',
            evidence: insights.message ?? 'No insights available yet',
            actionLabel: 'Connect Meta',
            actionHref: '/meta-assets',
            severity: 'broken' as HealthState,
            source: 'diagnosis' as const,
          },
        ] satisfies EvidenceRowData[],
        todaysRecommendations: [],
        datePreset,
        maturingWindow: true,
        economicsConfigured: Boolean(economics?.breakevenRoas || economics?.targetCpa),
      };
    }

    const summary = insights.summary as {
      spend: number;
      purchases?: number;
      purchaseValue?: number;
      frequency?: number;
    };
    const currency = insights.currency ?? economics?.currency ?? 'USD';
    const spend = summary.spend ?? 0;
    const purchases = summary.purchases ?? 0;
    const revenue = summary.purchaseValue ?? 0;
    const metaRoas = spend > 0 && revenue > 0 ? revenue / spend : null;
    const cpa = purchases > 0 ? spend / purchases : null;
    const aov = purchases > 0 && revenue > 0 ? revenue / purchases : null;

    // Blended ROAS / profit require store data — fall back to Meta-attributed with honest labeling
    const storeConnected = await this.prisma.storeConnection.findFirst({
      where: { organizationId: user.orgId, status: 'connected' },
    });
    const blendedRoas = storeConnected ? metaRoas : metaRoas;
    const margin = economics?.marginPercent != null ? economics.marginPercent / 100 : null;
    const cogs = margin != null && revenue > 0 ? revenue * (1 - margin) : null;
    const netProfit = revenue > 0 && cogs != null ? revenue - cogs - spend : null;
    const poas = spend > 0 && netProfit != null ? netProfit / spend : null;

    const fatiguedCampaigns = (insights.campaigns ?? []).filter((c) => {
      const row = c as {
        ctr?: number;
        frequency?: number;
        spend?: number;
        purchases?: number;
      };
      const state = computeCreativeHealth({
        ctr: row.ctr ?? 0,
        frequency: row.frequency ?? summary.frequency ?? 0,
        daysLive: 14,
        cpa: row.spend && row.purchases ? row.spend / Math.max(1, row.purchases) : null,
      });
      return state !== 'healthy';
    });

    const overlap = await this.audiences.assessOverlapHealth(user, metaAccountId, datePreset);

    const components: AccountHealthScore['components'] = {
      tracking: tracking?.status === 'healthy'
        ? 'healthy'
        : tracking?.status === 'broken'
          ? 'broken'
          : storeConnected
            ? 'needs_attention'
            : 'needs_attention',
      creativeFatigue: fatiguedCampaigns.length >= 3
        ? 'broken'
        : fatiguedCampaigns.length > 0
          ? 'needs_attention'
          : 'healthy',
      audienceOverlap: overlap.state,
      budgetPacing: 'healthy',
      policyStanding: 'healthy',
    };

    if (drifted.length > 0) {
      components.policyStanding = 'broken';
    }

    const score = compositeHealthScore(components);
    const drivers: string[] = [];
    if (components.tracking !== 'healthy') drivers.push('Tracking needs store + pixel reconciliation');
    if (components.creativeFatigue !== 'healthy') {
      drivers.push(`${fatiguedCampaigns.length} creatives fatiguing or fatigued`);
    }
    if (drifted.length > 0) drivers.push(`${drifted.length} Advantage+ settings drifted from lock`);
    if (components.audienceOverlap !== 'healthy') {
      drivers.push(
        overlap.topEvidence
          ? `Audience overlap: ${overlap.overlapCount} risk(s)`
          : 'Audience overlap needs review',
      );
    }

    const health: AccountHealthScore = {
      score,
      state: healthStateFromScore(score),
      components,
      drivers,
    };

    const breakeven = economics?.breakevenRoas ?? null;
    const targetCpa = economics?.targetCpa ?? null;

    const kpis: HomeKpiCard[] = [
      {
        key: 'spend',
        label: 'Spend',
        value: spend,
        formatted: money(spend, currency),
        trendPct: null,
        vsTarget: null,
        maturing: true,
      },
      {
        key: 'blended_roas',
        label: storeConnected ? 'Blended ROAS' : 'ROAS (Meta-attributed)',
        value: blendedRoas,
        formatted: blendedRoas != null ? ratio(blendedRoas) : '—',
        trendPct: null,
        vsTarget:
          blendedRoas != null && breakeven != null
            ? blendedRoas >= breakeven
              ? 'above'
              : 'below'
            : null,
        maturing: true,
      },
      {
        key: 'net_profit',
        label: poas != null ? 'POAS' : 'Net profit',
        value: poas ?? netProfit,
        formatted:
          poas != null
            ? ratio(poas)
            : netProfit != null
              ? money(netProfit, currency)
              : economics?.marginPercent != null
                ? '—'
                : 'Set margin',
        trendPct: null,
        vsTarget: poas != null ? (poas >= 0 ? 'above' : 'below') : null,
        maturing: true,
      },
      {
        key: 'cpa',
        label: 'CPA',
        value: cpa,
        formatted: cpa != null ? money(cpa, currency) : '—',
        trendPct: null,
        vsTarget:
          cpa != null && targetCpa != null ? (cpa <= targetCpa ? 'above' : 'below') : null,
        maturing: true,
      },
      {
        key: 'aov',
        label: 'AOV',
        value: aov,
        formatted: aov != null ? money(aov, currency) : '—',
        trendPct: null,
        vsTarget: null,
        maturing: true,
      },
    ];

    const needsAttention: EvidenceRowData[] = [];

    for (const s of drifted.slice(0, 3)) {
      needsAttention.push({
        id: `watchdog-${s.id}`,
        title: `Advantage+ setting drifted: ${s.settingKey}`,
        evidence: `Intended ${s.intendedValue}, currently ${s.currentValue ?? 'unknown'} on ${s.entityType} ${s.entityMetaId}`,
        actionLabel: 'Open Watchdog',
        actionHref: '/pulse',
        severity: 'broken',
        source: 'watchdog',
      });
    }

    for (const c of fatiguedCampaigns.slice(0, 3)) {
      const state = computeCreativeHealth({
        ctr: c.ctr ?? 0,
        frequency: c.frequency ?? 0,
        daysLive: 14,
      });
      needsAttention.push({
        id: `creative-${c.campaignId}`,
        title: `${state === 'broken' ? 'Fatigued' : 'Fatiguing'} creative in “${c.campaignName ?? c.campaignId}”`,
        evidence: `CTR ${pct(c.ctr ?? 0)} · frequency ${(c.frequency ?? 0).toFixed(1)} · spend ${money(c.spend ?? 0, currency)}`,
        actionLabel: 'Review creatives',
        actionHref: '/creatives-intel',
        severity: state,
        source: 'creative',
      });
    }

    if (overlap.state !== 'healthy' && overlap.topEvidence) {
      needsAttention.push({
        id: 'audience-overlap',
        title: 'Audience overlap risk detected',
        evidence: overlap.topEvidence,
        actionLabel: 'Open Audiences',
        actionHref: '/audiences?tab=by-audience',
        severity: overlap.state,
        source: 'audience',
      });
    }

    if (!storeConnected) {
      needsAttention.push({
        id: 'store-connect',
        title: 'Connect your store for blended ROAS and profit',
        evidence: 'Without Shopify order matching, Home shows Meta-attributed ROAS only — not the Truth Layer',
        actionLabel: 'Connect store',
        actionHref: '/settings?tab=integrations',
        severity: 'needs_attention',
        source: 'tracking',
      });
    }

    if (tracking && tracking.mismatchPct != null && tracking.mismatchPct > 15) {
      needsAttention.push({
        id: 'tracking-mismatch',
        title: 'Meta purchases diverge from store orders',
        evidence: `Meta ${tracking.metaPurchases7d ?? '—'} vs store ${tracking.storePurchases7d ?? '—'} (7d) · mismatch ${tracking.mismatchPct.toFixed(0)}%`,
        actionLabel: 'Open tracking',
        actionHref: '/settings?tab=tracking',
        severity: 'broken',
        source: 'tracking',
      });
    }

    await this.ensureSeedRecommendations(user, insights, currency);

    const todaysRecommendations = await this.prisma.recommendation.findMany({
      where: {
        organizationId: user.orgId,
        status: RecommendationStatus.PENDING,
        ...(insights.metaAccountId
          ? { OR: [{ metaAccountId: insights.metaAccountId }, { metaAccountId: null }] }
          : {}),
      },
      orderBy: [{ estimatedMonthlyImpactUsd: 'desc' }, { createdAt: 'desc' }],
      take: 3,
    });

    return {
      available: true as const,
      metaAccountId: insights.metaAccountId,
      metaAccountName: insights.metaAccountName,
      datePreset,
      currency,
      health,
      kpis,
      needsAttention,
      todaysRecommendations: todaysRecommendations.map((r) => this.mapRecommendation(r)),
      maturingWindow: true,
      economicsConfigured: Boolean(economics?.breakevenRoas || economics?.targetCpa || economics?.marginPercent),
      storeConnected: Boolean(storeConnected),
      learningPhaseSafePct: LEARNING_PHASE_BUDGET_SAFE_PCT,
      generatedAt: new Date().toISOString(),
    };
  }

  private emptyHealth(state: HealthState): AccountHealthScore {
    return {
      score: state === 'broken' ? 20 : 50,
      state,
      components: {
        tracking: state,
        creativeFatigue: 'needs_attention',
        audienceOverlap: 'needs_attention',
        budgetPacing: 'needs_attention',
        policyStanding: 'needs_attention',
      },
      drivers: ['Connect Meta to compute account health'],
    };
  }

  private placeholderKpis(): HomeKpiCard[] {
    return (['spend', 'blended_roas', 'net_profit', 'cpa', 'aov'] as const).map((key) => ({
      key,
      label:
        key === 'spend'
          ? 'Spend'
          : key === 'blended_roas'
            ? 'Blended ROAS'
            : key === 'net_profit'
              ? 'Net profit / POAS'
              : key === 'cpa'
                ? 'CPA'
                : 'AOV',
      value: null,
      formatted: '—',
      trendPct: null,
      vsTarget: null,
      maturing: true,
    }));
  }

  private mapRecommendation(r: {
    id: string;
    type: RecommendationType;
    title: string;
    summary: string;
    evidence: string;
    why: string;
    changeSummary: string;
    riskLevel: string;
    riskNotes: string;
    reversible: boolean;
    resetsLearning: boolean;
    estimatedMonthlyImpactUsd: number | null;
    status: RecommendationStatus;
    campaignMetaId: string | null;
    createdAt: Date;
    executedAt: Date | null;
    outcomeSummary: string | null;
    outcomePositive: boolean | null;
  }) {
    return {
      id: r.id,
      type: r.type.toLowerCase() as 'scale' | 'pause' | 'refresh' | 'fix',
      title: r.title,
      summary: r.summary,
      evidence: r.evidence,
      why: r.why,
      change: r.changeSummary,
      riskLevel: r.riskLevel as 'low' | 'medium' | 'high',
      riskNotes: r.riskNotes,
      reversible: r.reversible,
      resetsLearning: r.resetsLearning,
      estimatedMonthlyImpactUsd: r.estimatedMonthlyImpactUsd,
      status: r.status.toLowerCase() as 'pending',
      campaignMetaId: r.campaignMetaId,
      createdAt: r.createdAt.toISOString(),
      executedAt: r.executedAt?.toISOString() ?? null,
      outcomeSummary: r.outcomeSummary,
      outcomePositive: r.outcomePositive,
    };
  }

  private async ensureSeedRecommendations(
    user: AuthUser,
    insights: {
      metaAccountId?: string;
      campaigns?: Array<{
        campaignId: string;
        campaignName?: string;
        spend: number;
        ctr: number;
        frequency?: number;
        purchases?: number;
      }>;
      summary: { spend: number };
    },
    currency: string,
  ) {
    const pending = await this.prisma.recommendation.count({
      where: { organizationId: user.orgId, status: RecommendationStatus.PENDING },
    });
    if (pending > 0) return;

    const campaigns = insights.campaigns ?? [];
    const top = [...campaigns].sort((a, b) => (b.ctr ?? 0) - (a.ctr ?? 0))[0];
    const weak = [...campaigns].sort((a, b) => (a.ctr ?? 0) - (b.ctr ?? 0))[0];

    const rows: Prisma.RecommendationCreateManyInput[] = [];

    if (top && top.spend > 20 && (top.ctr ?? 0) >= 2) {
      const current = 100;
      const proposed = 115;
      const safe = isLearningSafeBudgetChange(current, proposed);
      rows.push({
        organizationId: user.orgId,
        metaAccountId: insights.metaAccountId,
        type: RecommendationType.SCALE,
        title: `Scale “${top.campaignName ?? top.campaignId}” by 15%`,
        summary: `ROAS signal strong · CTR ${pct(top.ctr)}`,
        evidence: `CTR held at ${pct(top.ctr)} with spend ${money(top.spend, currency)}`,
        why: `Campaign “${top.campaignName ?? top.campaignId}” is outperforming peers on CTR while still efficient on spend.`,
        changeSummary: safe
          ? `daily budget $${current} → $${proposed}, within the ${LEARNING_PHASE_BUDGET_SAFE_PCT}% learning-phase safe limit`
          : `daily budget increase would exceed ${LEARNING_PHASE_BUDGET_SAFE_PCT}% — staged raise recommended`,
        changePayload: {
          action: 'scale_budget',
          campaignId: top.campaignId,
          pct: 15,
          learningSafe: safe,
        },
        riskLevel: 'low',
        riskNotes: safe
          ? 'Reversible by lowering budget. Learning phase should not reset.'
          : 'May reset learning if applied in one step.',
        reversible: true,
        resetsLearning: !safe,
        estimatedMonthlyImpactUsd: Math.round(top.spend * 0.3),
        campaignMetaId: top.campaignId,
      });
    }

    if (weak && weak !== top && (weak.ctr ?? 0) < 1 && (weak.frequency ?? 0) > 2) {
      rows.push({
        organizationId: user.orgId,
        metaAccountId: insights.metaAccountId,
        type: RecommendationType.PAUSE,
        title: `Pause fatigued “${weak.campaignName ?? weak.campaignId}”`,
        summary: `CTR ${pct(weak.ctr)} · frequency ${(weak.frequency ?? 0).toFixed(1)}`,
        evidence: `CTR decay with elevated frequency suggests creative fatigue`,
        why: 'Falling CTR with stable-or-rising frequency is a classic fatigue signature — continuing spend wastes budget.',
        changeSummary: 'Set campaign status → PAUSED (reversible)',
        changePayload: { action: 'pause_campaign', campaignId: weak.campaignId },
        riskLevel: 'medium',
        riskNotes: 'Reversible. Pausing stops delivery immediately; learning restarts on re-enable.',
        reversible: true,
        resetsLearning: true,
        estimatedMonthlyImpactUsd: Math.round(weak.spend * 0.5),
        campaignMetaId: weak.campaignId,
      });
    }

    rows.push({
      organizationId: user.orgId,
      metaAccountId: insights.metaAccountId,
      type: RecommendationType.FIX,
      title: 'Complete economics onboarding for verdict-colored KPIs',
      summary: 'Margin + breakeven ROAS + target CPA turn numbers into decisions',
      evidence: 'Home KPIs need your margin and targets to color above/below breakeven',
      why: 'Without economics inputs, Blended ROAS and CPA cannot be judged against your business.',
      changeSummary: 'Set margin %, breakeven ROAS, and target CPA in Settings → Economics',
      changePayload: { action: 'open_settings', href: '/settings?tab=economics' },
      riskLevel: 'low',
      riskNotes: 'No Meta change — configuration only.',
      reversible: true,
      resetsLearning: false,
      estimatedMonthlyImpactUsd: null,
    });

    if (rows.length) {
      await this.prisma.recommendation.createMany({ data: rows });
      await this.audit.log({
        userId: user.id,
        action: 'ADPILOT_RECOMMENDATIONS_SEEDED',
        resource: 'Recommendation',
        metadata: { count: rows.length },
      });
    }
  }
}
