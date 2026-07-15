import { Injectable, Logger } from '@nestjs/common';
import {
  classifyCreativePerformance,
  type CreativePerformanceSegment,
} from '@bulk-ads/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { MetaService } from '../meta/meta.service';
import { MetaApiService, normalizeMetaInsightsDatePreset, type MetaInsightsDatePreset, type MetaInsightsTimeRange } from '../meta/meta-api.service';
import { parseOptionalMetaAccountDbId } from '../meta/meta-account-id.util';
import { MetaAppCredentialsService } from '../meta/meta-app-credentials.service';
import type { AuthUser } from '../../common/decorators/current-user.decorator';

function parseMetric(value?: string): number {
  if (!value) return 0;
  const n = parseFloat(value);
  return Number.isFinite(n) ? n : 0;
}

@Injectable()
export class CreativesService {
  private readonly logger = new Logger(CreativesService.name);
  private insightCache = new Map<string, { expires: number; data: Map<string, ReturnType<typeof parseAdInsight>> }>();

  constructor(
    private prisma: PrismaService,
    private metaService: MetaService,
    private metaApi: MetaApiService,
    private metaAppCredentials: MetaAppCredentialsService,
  ) {}

  async list(
    user: AuthUser,
    page = 1,
    limit = 50,
    metaAccountId?: string,
    segments?: CreativePerformanceSegment[],
    datePreset: MetaInsightsDatePreset = 'last_7d',
    timeRange?: MetaInsightsTimeRange,
  ) {
    const orgId = user.orgId;
    const accountDbId = parseOptionalMetaAccountDbId(metaAccountId, this.logger, 'creatives.list');
    datePreset = normalizeMetaInsightsDatePreset(datePreset);
    const jobWhere: Record<string, unknown> = { organizationId: orgId };
    if (accountDbId) jobWhere.metaAccountId = accountDbId;
    const pageNum = Math.max(1, Number(page) || 1);
    const limitNum = Math.min(Math.max(1, Number(limit) || 50), 200);
    const skip = (pageNum - 1) * limitNum;

    const insightMap = await this.loadAdInsights(user, accountDbId, datePreset, timeRange);

    const [rawItems, total] = await Promise.all([
      this.prisma.creativeGroup.findMany({
        where: { organizationId: orgId, uploadJob: jobWhere },
        skip,
        take: limitNum,
        orderBy: { createdAt: 'desc' },
        include: {
          uploadJob: {
            select: {
              id: true,
              name: true,
              status: true,
              cta: true,
              publishStatus: true,
              metaAccountId: true,
            },
          },
          metaCreative: { select: { metaCreativeId: true, status: true, errorMessage: true } },
          metaAd: { select: { metaAdId: true, status: true, errorMessage: true } },
          assets: { select: { type: true, filename: true, uploadStatus: true } },
        },
      }),
      this.prisma.creativeGroup.count({
        where: { organizationId: orgId, uploadJob: jobWhere },
      }),
    ]);

    const items = rawItems.map((row) => {
      const metrics = row.metaAd?.metaAdId ? insightMap.get(row.metaAd.metaAdId) : undefined;
      const segment = classifyCreativePerformance(metrics);
      return {
        ...row,
        performance: metrics ?? null,
        segment,
      };
    });

    const activeSegments =
      segments?.length && !segments.includes('unknown' as CreativePerformanceSegment)
        ? segments
        : (['winning', 'medium', 'low', 'fatigued', 'unknown'] as CreativePerformanceSegment[]);

    const filtered =
      segments?.length
        ? items.filter((item) => activeSegments.includes(item.segment))
        : items;

    const segmentCounts = items.reduce(
      (acc, item) => {
        acc[item.segment] = (acc[item.segment] ?? 0) + 1;
        return acc;
      },
      {} as Record<CreativePerformanceSegment, number>,
    );

    return {
      items: filtered,
      total,
      page: pageNum,
      limit: limitNum,
      segmentCounts,
      datePreset,
      timeRange: timeRange ?? null,
    };
  }

  private async loadAdInsights(
    user: AuthUser,
    metaAccountId: string | undefined,
    datePreset: MetaInsightsDatePreset,
    timeRange?: MetaInsightsTimeRange,
  ) {
    const cacheKey = `${user.orgId}:${metaAccountId ?? 'all'}:${datePreset}:${timeRange ? JSON.stringify(timeRange) : ''}`;
    const cached = this.insightCache.get(cacheKey);
    if (cached && cached.expires > Date.now()) {
      return cached.data;
    }

    const map = new Map<string, ReturnType<typeof parseAdInsight>>();
    if (!metaAccountId) return map;

    try {
      const account = await this.prisma.metaAccount.findFirst({
        where: { id: metaAccountId, organizationId: user.orgId, isActive: true },
      });
      if (!account) return map;

      const token = await this.metaService.getAccessToken(account.id);
      const credentials = await this.metaAppCredentials.resolveForUser(user.id);
      const rows = await this.metaApi.getAdLevelInsights(token, account.metaAccountId, {
        datePreset,
        timeRange,
        credentials,
      });

      for (const row of rows) {
        if (row.ad_id) {
          map.set(row.ad_id, parseAdInsight(row));
        }
      }

      this.insightCache.set(cacheKey, { expires: Date.now() + 5 * 60_000, data: map });
    } catch (err) {
      this.logger.warn({ err: (err as Error).message }, 'Ad-level insights unavailable');
    }

    return map;
  }
}

function parseAdInsight(row: {
  impressions?: string;
  clicks?: string;
  spend?: string;
  ctr?: string;
  frequency?: string;
}) {
  return {
    impressions: parseMetric(row.impressions),
    clicks: parseMetric(row.clicks),
    spend: parseMetric(row.spend),
    ctr: parseMetric(row.ctr),
    frequency: parseMetric(row.frequency),
  };
}
