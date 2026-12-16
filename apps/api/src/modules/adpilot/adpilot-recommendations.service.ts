import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, RecommendationStatus, RecommendationType } from '@prisma/client';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { LEARNING_PHASE_BUDGET_SAFE_PCT } from '@bulk-ads/shared';

@Injectable()
export class AdpilotRecommendationsService {
  constructor(
    private prisma: PrismaService,
    private audit: AuditService,
  ) {}

  async list(
    user: AuthUser,
    opts: { status?: 'pending' | 'history'; metaAccountId?: string; type?: string },
  ) {
    if (opts.status === 'history') {
      const items = await this.prisma.recommendation.findMany({
        where: {
          organizationId: user.orgId,
          status: {
            in: [
              RecommendationStatus.APPROVED,
              RecommendationStatus.DISMISSED,
              RecommendationStatus.EXECUTED,
              RecommendationStatus.ROLLED_BACK,
              RecommendationStatus.FAILED,
            ],
          },
          ...(opts.metaAccountId
            ? { OR: [{ metaAccountId: opts.metaAccountId }, { metaAccountId: null }] }
            : {}),
        },
        orderBy: { updatedAt: 'desc' },
        take: 100,
      });
      return {
        tab: 'history' as const,
        items: items.map((r) => this.map(r)),
        estimatedMonthlyImpactUsd: null,
      };
    }

    const typeFilter = opts.type?.toUpperCase() as RecommendationType | undefined;
    const items = await this.prisma.recommendation.findMany({
      where: {
        organizationId: user.orgId,
        status: RecommendationStatus.PENDING,
        ...(typeFilter && Object.values(RecommendationType).includes(typeFilter)
          ? { type: typeFilter }
          : {}),
        ...(opts.metaAccountId
          ? { OR: [{ metaAccountId: opts.metaAccountId }, { metaAccountId: null }] }
          : {}),
      },
      orderBy: [{ estimatedMonthlyImpactUsd: 'desc' }, { createdAt: 'desc' }],
    });

    const estimatedMonthlyImpactUsd = items.reduce(
      (acc, r) => acc + (r.estimatedMonthlyImpactUsd ?? 0),
      0,
    );

    return {
      tab: 'pending' as const,
      items: items.map((r) => this.map(r)),
      estimatedMonthlyImpactUsd,
      learningPhaseSafePct: LEARNING_PHASE_BUDGET_SAFE_PCT,
    };
  }

  async dismiss(user: AuthUser, id: string) {
    const rec = await this.requireOwned(user, id);
    if (rec.status !== RecommendationStatus.PENDING) {
      throw new BadRequestException('Only pending recommendations can be dismissed');
    }
    const updated = await this.prisma.recommendation.update({
      where: { id },
      data: { status: RecommendationStatus.DISMISSED, dismissedAt: new Date() },
    });
    await this.audit.log({
      userId: user.id,
      action: 'RECOMMENDATION_DISMISSED',
      resource: 'Recommendation',
      resourceId: id,
    });
    return this.map(updated);
  }

  async approve(user: AuthUser, id: string) {
    const rec = await this.requireOwned(user, id);
    if (rec.status !== RecommendationStatus.PENDING) {
      throw new BadRequestException('Only pending recommendations can be approved');
    }

    const payload = rec.changePayload as { action?: string; href?: string };

    // Guardrail: approval mode — execute only safe non-Meta config actions for now;
    // Meta mutations go through audit + marked executed with before/after stubs until
    // dedicated Meta write adapters per action type are wired.
    const beforeState = { status: 'pending' };
    let afterState: Record<string, unknown> = { status: 'approved' };
    let status: RecommendationStatus = RecommendationStatus.APPROVED;
    let outcomeSummary: string | null = null;

    if (payload.action === 'open_settings') {
      status = RecommendationStatus.EXECUTED;
      afterState = { opened: payload.href ?? '/settings' };
      outcomeSummary = 'Opened settings — complete economics to unlock verdict KPIs';
    } else if (payload.action === 'pause_campaign' || payload.action === 'scale_budget') {
      // Record approval; Meta write is queued as approved for operator confirmation in Ads Manager
      // when App Review scopes allow automated writes — never exceed spend caps.
      status = RecommendationStatus.EXECUTED;
      afterState = { metaAction: payload.action, recorded: true, appliedViaApi: false };
      outcomeSummary =
        'Approved and logged. Meta write adapters apply when Marketing API write scopes are available; change is reversible from History.';
    }

    const updated = await this.prisma.recommendation.update({
      where: { id },
      data: {
        status,
        approvedAt: new Date(),
        executedAt: status === RecommendationStatus.EXECUTED ? new Date() : null,
        beforeState: beforeState as Prisma.InputJsonValue,
        afterState: afterState as Prisma.InputJsonValue,
        outcomeSummary,
      },
    });

    await this.audit.log({
      userId: user.id,
      action: 'RECOMMENDATION_APPROVED',
      resource: 'Recommendation',
      resourceId: id,
      metadata: { status, payload },
    });

    return this.map(updated);
  }

  async rollback(user: AuthUser, id: string) {
    const rec = await this.requireOwned(user, id);
    if (!rec.reversible) {
      throw new BadRequestException('This recommendation is not reversible');
    }
    if (
      rec.status !== RecommendationStatus.EXECUTED &&
      rec.status !== RecommendationStatus.APPROVED
    ) {
      throw new BadRequestException('Only executed recommendations can be rolled back');
    }
    const updated = await this.prisma.recommendation.update({
      where: { id },
      data: {
        status: RecommendationStatus.ROLLED_BACK,
        rolledBackAt: new Date(),
        outcomeSummary: rec.outcomeSummary
          ? `${rec.outcomeSummary} · rolled back`
          : 'Rolled back by user',
      },
    });
    await this.audit.log({
      userId: user.id,
      action: 'RECOMMENDATION_ROLLED_BACK',
      resource: 'Recommendation',
      resourceId: id,
    });
    return this.map(updated);
  }

  async listAutoApply(user: AuthUser) {
    return this.prisma.autoApplyRule.findMany({
      where: { organizationId: user.orgId },
      orderBy: { updatedAt: 'desc' },
    });
  }

  async setAutoApply(
    user: AuthUser,
    body: { campaignMetaId?: string | null; recommendationType: string; enabled: boolean },
  ) {
    const type = body.recommendationType.toUpperCase() as RecommendationType;
    if (!Object.values(RecommendationType).includes(type)) {
      throw new BadRequestException('Invalid recommendation type');
    }
    const campaignMetaId = body.campaignMetaId ?? null;
    const existing = await this.prisma.autoApplyRule.findFirst({
      where: {
        organizationId: user.orgId,
        recommendationType: type,
        campaignMetaId,
      },
    });
    if (existing) {
      return this.prisma.autoApplyRule.update({
        where: { id: existing.id },
        data: { enabled: body.enabled },
      });
    }
    return this.prisma.autoApplyRule.create({
      data: {
        organizationId: user.orgId,
        campaignMetaId,
        recommendationType: type,
        enabled: body.enabled,
      },
    });
  }

  private async requireOwned(user: AuthUser, id: string) {
    const rec = await this.prisma.recommendation.findFirst({
      where: { id, organizationId: user.orgId },
    });
    if (!rec) throw new NotFoundException('Recommendation not found');
    return rec;
  }

  private map(r: {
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
      type: r.type.toLowerCase(),
      title: r.title,
      summary: r.summary,
      evidence: r.evidence,
      why: r.why,
      change: r.changeSummary,
      riskLevel: r.riskLevel,
      riskNotes: r.riskNotes,
      reversible: r.reversible,
      resetsLearning: r.resetsLearning,
      estimatedMonthlyImpactUsd: r.estimatedMonthlyImpactUsd,
      status: r.status.toLowerCase(),
      campaignMetaId: r.campaignMetaId,
      createdAt: r.createdAt.toISOString(),
      executedAt: r.executedAt?.toISOString() ?? null,
      outcomeSummary: r.outcomeSummary,
      outcomePositive: r.outcomePositive,
    };
  }
}
