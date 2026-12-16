import { Injectable, Logger } from '@nestjs/common';
import { metaAuthMessageFromGraph, META_LOGIN_REQUIRED_SCOPES } from '@bulk-ads/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { MetaApiService, normalizeMetaInsightsDatePreset, type MetaInsightsDatePreset, type MetaInsightsTimeRange } from '../meta/meta-api.service';
import { parseOptionalMetaAccountDbId } from '../meta/meta-account-id.util';
import { MetaService } from '../meta/meta.service';
import type { AuthUser } from '../../common/decorators/current-user.decorator';

const DEMO_META_ACCOUNT_IDS = new Set(['demo-account', 'mock-ad-account']);
const ADS_INSIGHTS_SCOPES = ['ads_read', 'ads_management'] as const;

function parseInsightMetric(value?: string): number {
  if (!value) return 0;
  const n = parseFloat(value);
  return Number.isFinite(n) ? n : 0;
}

/** Prefer omni_purchase / purchase / offsite_conversion.fb_pixel_purchase. */
function parsePurchaseMetrics(row: {
  actions?: Array<{ action_type?: string; value?: string }>;
  action_values?: Array<{ action_type?: string; value?: string }>;
}): { purchases: number; purchaseValue: number } {
  const prefer = [
    'omni_purchase',
    'purchase',
    'offsite_conversion.fb_pixel_purchase',
    'web_in_store_purchase',
  ];
  const pick = (items?: Array<{ action_type?: string; value?: string }>) => {
    if (!items?.length) return 0;
    for (const type of prefer) {
      const hit = items.find((a) => a.action_type === type);
      if (hit) return parseInsightMetric(hit.value);
    }
    return 0;
  };
  return {
    purchases: pick(row.actions),
    purchaseValue: pick(row.action_values),
  };
}

function sumInsightRows(
  rows: {
    impressions?: string;
    clicks?: string;
    spend?: string;
    reach?: string;
    frequency?: string;
    inline_link_clicks?: string;
    actions?: Array<{ action_type?: string; value?: string }>;
    action_values?: Array<{ action_type?: string; value?: string }>;
  }[],
) {
  const impressions = rows.reduce((acc, r) => acc + parseInsightMetric(r.impressions), 0);
  const clicks = rows.reduce((acc, r) => acc + parseInsightMetric(r.clicks), 0);
  const spend = rows.reduce((acc, r) => acc + parseInsightMetric(r.spend), 0);
  const reach = rows.reduce((acc, r) => acc + parseInsightMetric(r.reach), 0);
  const inlineLinkClicks = rows.reduce((acc, r) => acc + parseInsightMetric(r.inline_link_clicks), 0);
  const purchases = rows.reduce((acc, r) => acc + parsePurchaseMetrics(r).purchases, 0);
  const purchaseValue = rows.reduce((acc, r) => acc + parsePurchaseMetrics(r).purchaseValue, 0);
  const ctr = impressions > 0 ? (clicks / impressions) * 100 : 0;
  const cpc = clicks > 0 ? spend / clicks : 0;
  const cpm = impressions > 0 ? (spend / impressions) * 1000 : 0;
  const freqValues = rows.map((r) => parseInsightMetric(r.frequency)).filter((v) => v > 0);
  const frequency =
    freqValues.length > 0 ? freqValues.reduce((a, b) => a + b, 0) / freqValues.length : 0;
  return {
    impressions,
    clicks,
    spend,
    reach,
    ctr: Math.round(ctr * 100) / 100,
    cpc: Math.round(cpc * 100) / 100,
    cpm: Math.round(cpm * 100) / 100,
    frequency: Math.round(frequency * 100) / 100,
    inlineLinkClicks,
    purchases: Math.round(purchases * 100) / 100,
    purchaseValue: Math.round(purchaseValue * 100) / 100,
  };
}

function summarizePageInsights(
  metrics: Array<{ name: string; values: Array<{ value?: number }> }>,
) {
  const totals: Record<string, number> = {};
  for (const m of metrics) {
    totals[m.name] = (m.values ?? []).reduce((sum, v) => sum + (v.value ?? 0), 0);
  }
  return {
    pageImpressions: totals.page_views ?? totals.page_impressions ?? 0,
    pageEngagedUsers: totals.page_post_engagements ?? totals.page_engaged_users ?? 0,
    pagePostEngagements: totals.page_post_engagements ?? 0,
    pageFans: totals.page_follows ?? totals.page_fans ?? 0,
  };
}

@Injectable()
export class MetricsService {
  private readonly logger = new Logger(MetricsService.name);

  constructor(
    private prisma: PrismaService,
    private metaApi: MetaApiService,
    private metaService: MetaService,
  ) {}

  async getDashboard(
    user: AuthUser,
    metaAccountId?: string,
    datePreset: MetaInsightsDatePreset = 'last_30d',
    timeRange?: MetaInsightsTimeRange,
  ) {
    const orgId = user.orgId;
    const userId = user.id;
    const accountDbId = parseOptionalMetaAccountDbId(metaAccountId, this.logger, 'metrics.dashboard');
    datePreset = normalizeMetaInsightsDatePreset(datePreset);
    const where: Record<string, unknown> = { organizationId: orgId, userId };
    if (accountDbId) where.metaAccountId = accountDbId;

    const accountWhere: Record<string, unknown> = { organizationId: orgId, userId };
    if (accountDbId) accountWhere.id = accountDbId;

    const fbWhere: Record<string, unknown> = { organizationId: orgId, userId };

    const [
      total,
      active,
      completed,
      failed,
      adsSum,
      totalCampaigns,
      totalAdSets,
      recentJobs,
      connectedAccounts,
      adAccounts,
      activeFacebookConnections,
    ] = await Promise.all([
      this.prisma.uploadJob.count({ where }),
      this.prisma.uploadJob.count({
        where: {
          ...where,
          status: { in: ['PROCESSING', 'QUEUED', 'VALIDATING'] },
        },
      }),
      this.prisma.uploadJob.count({ where: { ...where, status: 'COMPLETED' } }),
      this.prisma.uploadJob.count({
        where: { ...where, status: { in: ['FAILED', 'PARTIALLY_FAILED'] } },
      }),
      this.prisma.uploadJob.aggregate({
        where,
        _sum: { createdAds: true, failedAds: true, totalCreatives: true },
      }),
      this.prisma.campaign.count({
        where: {
          organizationId: orgId,
          metaAccount: { userId, ...(accountDbId ? { id: accountDbId } : {}) },
        },
      }),
      this.prisma.adSet.count({
        where: {
          campaign: {
            organizationId: orgId,
            metaAccount: { userId, ...(accountDbId ? { id: accountDbId } : {}) },
          },
        },
      }),
      this.prisma.uploadJob.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: 10,
        select: {
          id: true,
          name: true,
          status: true,
          createdAds: true,
          failedAds: true,
          totalCreatives: true,
          createdAt: true,
        },
      }),
      this.prisma.facebookAccount.count({
        where: { ...fbWhere, tokenStatus: 'ACTIVE' },
      }),
      this.prisma.metaAccount.count({
        where: { ...accountWhere, isActive: true },
      }),
      this.prisma.facebookAccount.count({
        where: { ...fbWhere, tokenStatus: 'ACTIVE', isPrimary: true },
      }),
    ]);

    const created = adsSum._sum.createdAds ?? 0;
    const totalAds = (adsSum._sum.totalCreatives ?? 0) || 1;
    const successRate = Math.round((created / totalAds) * 100);

    const rangeStart = timeRange
      ? new Date(timeRange.since)
      : (() => {
          const d = new Date();
          const days =
            datePreset === 'last_30d' || datePreset === 'last_month'
              ? 30
              : datePreset === 'last_28d' || datePreset === 'last_14d'
                ? 14
                : datePreset === 'last_90d'
                  ? 30
                  : datePreset === 'last_3d'
                  ? 3
                  : datePreset === 'today' || datePreset === 'yesterday'
                    ? 1
                    : 7;
          d.setDate(d.getDate() - days);
          return d;
        })();

    const jobs = await this.prisma.uploadJob.findMany({
      where: { ...where, createdAt: { gte: rangeStart } },
      select: { createdAt: true, createdAds: true, failedAds: true, status: true },
    });

    const dailyMap = new Map<
      string,
      { uploads: number; created: number; failed: number; success: number }
    >();
    for (const j of jobs) {
      const key = j.createdAt.toISOString().split('T')[0];
      const entry = dailyMap.get(key) ?? { uploads: 0, created: 0, failed: 0, success: 0 };
      entry.uploads += 1;
      entry.created += j.createdAds;
      entry.failed += j.failedAds;
      if (j.status === 'COMPLETED') entry.success += 1;
      dailyMap.set(key, entry);
    }

    const dailyUploads = Array.from(dailyMap.entries()).map(([date, v]) => ({
      date,
      uploads: v.uploads,
      created: v.created,
      failed: v.failed,
      successRate: v.uploads > 0 ? Math.round((v.success / v.uploads) * 100) : 0,
      failureRate: v.created + v.failed > 0 ? Math.round((v.failed / (v.created + v.failed)) * 100) : 0,
    }));

    return {
      totalJobs: total,
      activeJobs: active,
      completedJobs: completed,
      failedJobs: failed,
      totalCampaigns,
      totalAdSets,
      totalAdsCreated: created,
      uploadSuccessRate: successRate,
      connectedAccounts,
      adAccounts,
      metaConnected: activeFacebookConnections > 0,
      charts: { dailyUploads, datePreset, timeRange: timeRange ?? null },
      recentActivity: recentJobs,
    };
  }

  async getAdInsights(
    user: AuthUser,
    metaAccountDbId?: string,
    datePreset: MetaInsightsDatePreset = 'last_7d',
    timeRange?: MetaInsightsTimeRange,
  ) {
    const accountDbId = parseOptionalMetaAccountDbId(metaAccountDbId, this.logger, 'metrics.adInsights');
    datePreset = normalizeMetaInsightsDatePreset(datePreset);
    const account = await this.resolveMetaAccount(user.orgId, user.id, accountDbId);
    if (!account) {
      return {
        available: false as const,
        reason: 'NO_AD_ACCOUNT' as const,
        message: 'Select an ad account on Meta Assets to view Ads Insights.',
      };
    }

    let accessToken: string;
    try {
      accessToken = await this.metaService.getAccessToken(account.id, user.id);
    } catch (err) {
      return {
        available: false as const,
        reason: 'TOKEN_ERROR' as const,
        message: (err as Error).message,
      };
    }

    try {
      const granted = await this.metaApi.getGrantedPermissions(accessToken);
      const grantedNames = granted.filter((p) => p.status === 'granted').map((p) => p.permission);
      const hasAdsScope = ADS_INSIGHTS_SCOPES.some((scope) => grantedNames.includes(scope));
      if (!hasAdsScope) {
        return {
          available: false as const,
          reason: 'PERMISSION_MISSING' as const,
          message:
            'Your Facebook token is missing ads_read or ads_management — Meta Ads Insights cannot be loaded.',
          fix: `Reconnect Facebook on Meta Assets and approve all permissions: ${META_LOGIN_REQUIRED_SCOPES.join(', ')}.`,
          grantedScopes: grantedNames,
        };
      }

      const [dailyRows, campaignRows, adSetRows] = await Promise.all([
        this.metaApi.getAdAccountInsights(accessToken, account.metaAccountId, {
          datePreset,
          timeRange,
          timeIncrement: 1,
        }),
        this.metaApi.getAdAccountCampaignInsights(accessToken, account.metaAccountId, {
          datePreset,
          timeRange,
          limit: 25,
        }),
        this.metaApi.getAdAccountAdSetInsights(accessToken, account.metaAccountId, {
          datePreset,
          timeRange,
          limit: 50,
        }).catch((err) => {
          this.logger.warn(
            { err: (err as Error).message },
            'Ad set insights unavailable; falling back to campaigns',
          );
          return [] as Awaited<ReturnType<MetaApiService['getAdAccountAdSetInsights']>>;
        }),
      ]);

      const summary = sumInsightRows(dailyRows.length ? dailyRows : campaignRows);
      const daily = dailyRows.map((row) => ({
        date: row.date_start ?? row.date_stop ?? '',
        impressions: parseInsightMetric(row.impressions),
        clicks: parseInsightMetric(row.clicks),
        spend: parseInsightMetric(row.spend),
        reach: parseInsightMetric(row.reach),
        inlineLinkClicks: parseInsightMetric(row.inline_link_clicks),
        purchases: parsePurchaseMetrics(row).purchases,
        purchaseValue: parsePurchaseMetrics(row).purchaseValue,
      }));

      const campaigns = campaignRows.map((row) => {
        const purchase = parsePurchaseMetrics(row);
        return {
          campaignId: row.campaign_id ?? '',
          campaignName: row.campaign_name ?? 'Unknown campaign',
          impressions: parseInsightMetric(row.impressions),
          clicks: parseInsightMetric(row.clicks),
          spend: parseInsightMetric(row.spend),
          reach: parseInsightMetric(row.reach),
          frequency: parseInsightMetric(row.frequency),
          ctr: parseInsightMetric(row.ctr),
          cpc: parseInsightMetric(row.cpc),
          cpm: parseInsightMetric(row.cpm),
          inlineLinkClicks: parseInsightMetric(row.inline_link_clicks),
          purchases: purchase.purchases,
          purchaseValue: purchase.purchaseValue,
        };
      });

      const adSets = adSetRows.map((row) => {
        const purchase = parsePurchaseMetrics(row);
        return {
          adSetId: row.adset_id ?? '',
          adSetName: row.adset_name ?? 'Unknown ad set',
          campaignId: row.campaign_id ?? '',
          campaignName: row.campaign_name ?? '',
          impressions: parseInsightMetric(row.impressions),
          clicks: parseInsightMetric(row.clicks),
          spend: parseInsightMetric(row.spend),
          reach: parseInsightMetric(row.reach),
          frequency: parseInsightMetric(row.frequency),
          ctr: parseInsightMetric(row.ctr),
          cpc: parseInsightMetric(row.cpc),
          cpm: parseInsightMetric(row.cpm),
          inlineLinkClicks: parseInsightMetric(row.inline_link_clicks),
          purchases: purchase.purchases,
          purchaseValue: purchase.purchaseValue,
        };
      });

      let pageInsights: {
        pageId: string;
        pageName: string | null;
        summary: ReturnType<typeof summarizePageInsights>;
        source: string;
      } | null = null;

      const hasReadInsights = grantedNames.includes('read_insights');
      if (hasReadInsights) {
        const page = await this.resolvePageForMetaAccount(account.id);
        if (page) {
          try {
            const pageMetrics = await this.metaApi.getPageInsights(accessToken, page.pageId, {
              datePreset,
            });
            pageInsights = {
              pageId: page.pageId,
              pageName: page.name,
              summary: summarizePageInsights(pageMetrics),
              source: 'GET /{page-id}/insights',
            };
          } catch (err) {
            this.logger.warn(
              { pageId: page.pageId, err: (err as Error).message },
              'Page Insights fetch failed',
            );
          }
        }
      }

      return {
        available: true as const,
        metaAccountId: account.id,
        metaAccountName: account.accountName,
        metaAdAccountId: account.metaAccountId,
        currency: account.currency ?? 'USD',
        datePreset,
        summary,
        daily,
        campaigns,
        adSets,
        pageInsights,
        hasActivity: summary.impressions > 0 || summary.clicks > 0 || summary.spend > 0,
        sources: {
          ads: 'GET /act_{ad-account-id}/insights',
          page: pageInsights ? 'GET /{page-id}/insights (read_insights)' : null,
        },
      };
    } catch (err) {
      const raw = err instanceof Error ? err.message : String(err);
      const friendly = metaAuthMessageFromGraph(raw);
      this.logger.warn(
        { orgId: user.orgId, metaAccountId: account.id, err: raw },
        'Ads Insights fetch failed',
      );
      return {
        available: false as const,
        reason: 'API_ERROR' as const,
        message: friendly?.message ?? 'Could not load Meta Ads Insights for this ad account.',
        fix:
          friendly?.fix ??
          'Ensure ads_read or ads_management is granted, then reconnect Facebook with all permissions including pages_read_engagement.',
        rawError: raw,
      };
    }
  }

  private async resolveMetaAccount(organizationId: string, userId: string, metaAccountDbId?: string) {
    const select = {
      id: true,
      metaAccountId: true,
      accountName: true,
      metaAdAccount: { select: { currency: true } },
    } as const;

    const mapAccount = (account: {
      id: string;
      metaAccountId: string;
      accountName: string | null;
      metaAdAccount: { currency: string | null } | null;
    }) => ({
      id: account.id,
      metaAccountId: account.metaAccountId,
      accountName: account.accountName,
      currency: account.metaAdAccount?.currency ?? null,
    });

    if (metaAccountDbId) {
      const account = await this.prisma.metaAccount.findFirst({
        where: { id: metaAccountDbId, organizationId, userId, isActive: true },
        select,
      });
      return account && !DEMO_META_ACCOUNT_IDS.has(account.metaAccountId)
        ? mapAccount(account)
        : null;
    }

    const org = await this.prisma.organization.findUnique({
      where: { id: organizationId },
      include: {
        selectedMetaAccount: { include: { metaAdAccount: { select: { currency: true } } } },
      },
    });
    const selected = org?.selectedMetaAccount;
    if (selected?.isActive && selected.userId === userId && !DEMO_META_ACCOUNT_IDS.has(selected.metaAccountId)) {
      return mapAccount(selected);
    }

    const fallback = await this.prisma.metaAccount.findFirst({
      where: {
        organizationId,
        userId,
        isActive: true,
        NOT: { metaAccountId: { in: [...DEMO_META_ACCOUNT_IDS] } },
      },
      orderBy: { updatedAt: 'desc' },
      select,
    });
    return fallback ? mapAccount(fallback) : null;
  }

  private async resolvePageForMetaAccount(metaAccountDbId: string) {
    const metaAccount = await this.prisma.metaAccount.findUnique({
      where: { id: metaAccountDbId },
      select: { facebookAccountId: true },
    });
    if (!metaAccount?.facebookAccountId) return null;
    return this.prisma.facebookPage.findFirst({
      where: { facebookAccountId: metaAccount.facebookAccountId },
      orderBy: [{ isSelected: 'desc' }, { updatedAt: 'desc' }],
      select: { pageId: true, name: true },
    });
  }

  async getUploadMetrics(user: AuthUser, metaAccountId?: string) {
    const accountDbId = parseOptionalMetaAccountDbId(metaAccountId, this.logger, 'metrics.uploads');
    const where: Record<string, unknown> = { organizationId: user.orgId, userId: user.id };
    if (accountDbId) where.metaAccountId = accountDbId;

    const [byStatus, recentFailures, avgDuration] = await Promise.all([
      this.prisma.uploadJob.groupBy({
        by: ['status'],
        where,
        _count: { id: true },
        _sum: { createdAds: true, failedAds: true, totalCreatives: true },
      }),
      this.prisma.jobLog.findMany({
        where: {
          level: 'ERROR',
          uploadJob: where,
        },
        orderBy: { createdAt: 'desc' },
        take: 20,
        select: {
          id: true,
          message: true,
          category: true,
          createdAt: true,
          uploadJobId: true,
        },
      }),
      this.prisma.uploadJob.findMany({
        where: { ...where, completedAt: { not: null }, startedAt: { not: null } },
        select: { startedAt: true, completedAt: true, totalCreatives: true },
        take: 100,
        orderBy: { completedAt: 'desc' },
      }),
    ]);

    const durations = avgDuration
      .map((j) =>
        j.startedAt && j.completedAt
          ? (j.completedAt.getTime() - j.startedAt.getTime()) / Math.max(j.totalCreatives, 1)
          : 0,
      )
      .filter((d) => d > 0);

    const avgMsPerCreative =
      durations.length > 0 ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length) : 0;

    return {
      byStatus,
      recentFailures,
      avgMsPerCreative,
      queueMode: process.env.SYNC_QUEUE === 'true' ? 'sync' : 'bull',
      storageProvider: process.env.STORAGE_PROVIDER ?? 'local',
    };
  }
}
