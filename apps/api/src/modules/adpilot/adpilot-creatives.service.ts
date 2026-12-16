import { Injectable } from '@nestjs/common';
import {
  classifyCreativeAngle,
  computeCreativeHealth,
  type CreativeAngle,
  type CreativeFormat,
  type CreativeIntelCard,
  type CreativesModuleResponse,
} from '@bulk-ads/shared';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../prisma/prisma.service';
import { MetricsService } from '../metrics/metrics.service';
import type { MetaInsightsDatePreset, MetaInsightsTimeRange } from '../meta/meta-api.service';

function avg(nums: number[]): number | null {
  if (nums.length === 0) return null;
  return Math.round((nums.reduce((a, b) => a + b, 0) / nums.length) * 100) / 100;
}

function groupBy<T extends string>(
  cards: CreativeIntelCard[],
  key: (c: CreativeIntelCard) => T,
): { key: T; count: number; avgRoas: number | null; avgSpend: number }[] {
  const map = new Map<T, CreativeIntelCard[]>();
  for (const c of cards) {
    const k = key(c);
    const list = map.get(k) ?? [];
    list.push(c);
    map.set(k, list);
  }
  return [...map.entries()].map(([k, list]) => ({
    key: k,
    count: list.length,
    avgRoas: avg(list.map((x) => x.roas).filter((n): n is number => n != null)),
    avgSpend: Math.round((list.reduce((a, b) => a + b.spend, 0) / list.length) * 100) / 100,
  }));
}

@Injectable()
export class AdpilotCreativesService {
  constructor(
    private prisma: PrismaService,
    private metrics: MetricsService,
  ) {}

  async getCreatives(
    user: AuthUser,
    metaAccountId?: string,
    datePreset: MetaInsightsDatePreset = 'last_7d',
    timeRange?: MetaInsightsTimeRange,
  ): Promise<CreativesModuleResponse> {
    const insights = await this.metrics.getAdInsights(user, metaAccountId, datePreset, timeRange);
    const watchlist = await this.prisma.competitorWatchlistEntry.findMany({
      where: { organizationId: user.orgId, active: true },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });

    if (!insights.available) {
      return {
        available: false,
        message: insights.message,
        currency: 'USD',
        datePreset,
        summary: { healthy: 0, fatiguing: 0, fatigued: 0, avgLifespanDays: null },
        creatives: [],
        byAngle: [],
        byFormat: [],
        competitors: {
          watchlist: watchlist.map((w) => ({
            id: w.id,
            pageId: w.pageId,
            pageName: w.pageName,
            pageUrl: w.pageUrl,
          })),
          ads: [],
          insight: {
            summary:
              'Add competitor Facebook Page IDs to the watchlist. Longevity signals from the Meta Ad Library will appear here — never fabricated performance.',
            href: '/creatives-intel?tab=competitors',
            hrefLabel: 'Competitors tab',
          },
        },
        insight: null,
      };
    }

    const frequency = insights.summary.frequency ?? 0;
    const creatives: CreativeIntelCard[] = (insights.campaigns ?? []).map((c) => {
      const daysLive = 14;
      const health = computeCreativeHealth({
        ctr: c.ctr ?? 0,
        frequency,
        daysLive,
        cpa: null,
      });
      const angle = classifyCreativeAngle(c.campaignName);
      const format: CreativeFormat = /video|reel|ugc/i.test(c.campaignName) ? 'video' : 'image';
      return {
        id: c.campaignId || c.campaignName,
        name: c.campaignName,
        thumbnailUrl: null,
        health,
        format,
        angle,
        daysLive,
        roas: null,
        spend: c.spend ?? 0,
        hookRate: format === 'video' ? null : null,
        holdRate: null,
        ctr: c.ctr ?? 0,
        frequency,
        campaignName: c.campaignName,
      };
    });

    const healthy = creatives.filter((c) => c.health === 'healthy').length;
    const fatiguing = creatives.filter((c) => c.health === 'needs_attention').length;
    const fatigued = creatives.filter((c) => c.health === 'broken').length;

    const byAngleRaw = groupBy(creatives, (c) => c.angle);
    const byFormatRaw = groupBy(creatives, (c) => c.format);

    const bestAngle = [...byAngleRaw]
      .filter((a) => a.key !== 'unknown' && a.count > 0)
      .sort((a, b) => (b.avgSpend ?? 0) - (a.avgSpend ?? 0))[0];

    const insight =
      fatiguing + fatigued > 0
        ? {
            summary: `${fatiguing} fatiguing and ${fatigued} fatigued creatives need replacement briefs this week.`,
            href: '/recommendations?type=refresh',
            hrefLabel: 'Refresh recommendations',
          }
        : bestAngle
          ? {
              summary: `“${bestAngle.key.replace(/_/g, ' ')}” is your strongest spend angle (${bestAngle.count} creatives). Generate similar briefs from the card panel.`,
              href: '/launch',
              hrefLabel: 'Open Launch',
            }
          : {
              summary: 'Gallery uses campaign-level Meta insights as a proxy until ad-level creative sync lands.',
            };

    return {
      available: true,
      currency: insights.currency ?? 'USD',
      datePreset,
      summary: {
        healthy,
        fatiguing,
        fatigued,
        avgLifespanDays: avg(creatives.map((c) => c.daysLive).filter((n): n is number => n != null)),
      },
      creatives,
      byAngle: byAngleRaw.map((r) => ({
        angle: r.key as CreativeAngle,
        count: r.count,
        avgRoas: r.avgRoas,
        avgSpend: r.avgSpend,
      })),
      byFormat: byFormatRaw.map((r) => ({
        format: r.key as CreativeFormat,
        count: r.count,
        avgRoas: r.avgRoas,
        avgSpend: r.avgSpend,
      })),
      competitors: {
        watchlist: watchlist.map((w) => ({
          id: w.id,
          pageId: w.pageId,
          pageName: w.pageName,
          pageUrl: w.pageUrl,
        })),
        ads: [],
        insight: {
          summary:
            watchlist.length === 0
              ? 'Watchlist is empty. Add competitor pages to monitor Ad Library longevity (days running / variants) — never claimed ROAS.'
              : `${watchlist.length} competitor page(s) watched. Ad Library ingest is next — alerts fire on launch bursts.`,
          href: '/creatives-intel?tab=competitors',
          hrefLabel: 'Manage watchlist',
        },
      },
      insight,
    };
  }

  async addCompetitor(
    user: AuthUser,
    body: { pageId: string; pageName: string; pageUrl?: string },
  ) {
    const pageId = body.pageId.trim();
    const pageName = body.pageName.trim() || pageId;
    return this.prisma.competitorWatchlistEntry.upsert({
      where: {
        organizationId_pageId: { organizationId: user.orgId, pageId },
      },
      create: {
        organizationId: user.orgId,
        pageId,
        pageName,
        pageUrl: body.pageUrl ?? null,
        active: true,
      },
      update: {
        pageName,
        pageUrl: body.pageUrl ?? null,
        active: true,
      },
    });
  }

  async removeCompetitor(user: AuthUser, id: string) {
    await this.prisma.competitorWatchlistEntry.updateMany({
      where: { id, organizationId: user.orgId },
      data: { active: false },
    });
    return { ok: true };
  }
}
