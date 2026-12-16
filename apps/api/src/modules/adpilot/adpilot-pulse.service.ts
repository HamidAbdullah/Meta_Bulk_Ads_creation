import { Injectable } from '@nestjs/common';
import { PulseRelevance } from '@prisma/client';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class AdpilotPulseService {
  constructor(private prisma: PrismaService) {}

  async getFeed(user: AuthUser, _metaAccountId?: string) {
    await this.ensureSeedPulse(user);

    const items = await this.prisma.pulseItem.findMany({
      where: {
        OR: [{ organizationId: user.orgId }, { organizationId: null }],
      },
      orderBy: { publishedAt: 'desc' },
      take: 50,
    });

    const affectsYou = items.filter((i) => i.relevance === PulseRelevance.AFFECTS_YOU);
    const worthWatching = items.filter((i) => i.relevance === PulseRelevance.WORTH_WATCHING);
    const low = items.filter((i) => i.relevance === PulseRelevance.LOW);

    return {
      affectsYou: affectsYou.map(this.mapPulse),
      worthWatching: worthWatching.map(this.mapPulse),
      lowCollapsed: low.map(this.mapPulse),
      slackConnected: false,
    };
  }

  async getWatchdog(user: AuthUser, metaAccountId?: string) {
    const settings = await this.prisma.watchdogSetting.findMany({
      where: {
        organizationId: user.orgId,
        ...(metaAccountId ? { metaAccountId } : {}),
      },
      orderBy: { updatedAt: 'desc' },
    });

    const drifted = settings.filter(
      (s) => s.currentValue != null && s.currentValue !== s.intendedValue,
    );

    return {
      settings: settings.map((s) => ({
        id: s.id,
        entityType: s.entityType,
        entityMetaId: s.entityMetaId,
        settingKey: s.settingKey,
        intendedValue: s.intendedValue,
        currentValue: s.currentValue,
        lastChangedAt: s.lastChangedAt?.toISOString() ?? null,
        lastChangedBy: s.lastChangedBy,
        locked: s.locked,
        drifted: s.currentValue != null && s.currentValue !== s.intendedValue,
      })),
      driftedCount: drifted.length,
      note:
        'Where the Marketing API cannot revert a setting, AdPilot shows guided manual steps rather than failing silently.',
    };
  }

  private mapPulse(i: {
    id: string;
    title: string;
    summary: string;
    publishedAt: Date;
    relevance: PulseRelevance;
    impactSummary: string | null;
    actionHref: string | null;
    sourceUrl: string | null;
  }) {
    return {
      id: i.id,
      title: i.title,
      summary: i.summary,
      publishedAt: i.publishedAt.toISOString(),
      relevance: i.relevance.toLowerCase(),
      impactSummary: i.impactSummary,
      actionHref: i.actionHref,
      sourceUrl: i.sourceUrl,
    };
  }

  private async ensureSeedPulse(user: AuthUser) {
    const count = await this.prisma.pulseItem.count({
      where: { organizationId: user.orgId },
    });
    if (count > 0) return;

    await this.prisma.pulseItem.createMany({
      data: [
        {
          organizationId: user.orgId,
          externalKey: 'advantage-plus-creative-enhancements-2026',
          title: 'Advantage+ creative enhancements can re-enable after campaign edits',
          summary:
            'Meta may turn enhancement toggles back on after structural edits. Watchdog locks your intended state.',
          publishedAt: new Date(),
          relevance: PulseRelevance.AFFECTS_YOU,
          impactSummary: 'Any campaign using Advantage+ creative is in scope — verify locks in Watchdog.',
          actionHref: '/pulse',
        },
        {
          organizationId: user.orgId,
          externalKey: 'reels-delivery-mix-note',
          title: 'Reels continues to take a rising share of delivery',
          summary:
            'If a majority of spend delivers to Reels, next creative batches should include 9:16-native cuts.',
          publishedAt: new Date(Date.now() - 86400000 * 2),
          relevance: PulseRelevance.WORTH_WATCHING,
          impactSummary: 'Feeds Launch brief templates and Creative By format analysis.',
          actionHref: '/creatives-intel',
        },
        {
          organizationId: user.orgId,
          externalKey: 'generic-api-version-note',
          title: 'Marketing API version cadence',
          summary: 'Routine platform note with low account-specific impact.',
          publishedAt: new Date(Date.now() - 86400000 * 10),
          relevance: PulseRelevance.LOW,
        },
      ],
    });
  }
}
