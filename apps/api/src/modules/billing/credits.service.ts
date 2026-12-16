import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
} from '@nestjs/common';
import {
  PLAN_ENTITLEMENTS,
  planHasFeature,
  publishCreditCost,
  type BillingPlanId,
  type CreditWalletSummary,
  type PlanFeature,
} from '@bulk-ads/shared';
import { CreditTransactionType, MediaType, SubscriptionPlan } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

@Injectable()
export class CreditsService {
  private readonly logger = new Logger(CreditsService.name);

  constructor(private prisma: PrismaService) {}

  currentPeriodKey(date = new Date()): string {
    const y = date.getUTCFullYear();
    const m = String(date.getUTCMonth() + 1).padStart(2, '0');
    return `${y}-${m}`;
  }

  planIdFromEnum(plan: SubscriptionPlan): BillingPlanId {
    return plan.toLowerCase() as BillingPlanId;
  }

  async getPlanId(organizationId: string): Promise<BillingPlanId> {
    const sub = await this.prisma.organizationSubscription.findUnique({
      where: { organizationId },
      select: { plan: true },
    });
    return this.planIdFromEnum(sub?.plan ?? SubscriptionPlan.FREE);
  }

  async assertFeature(organizationId: string, feature: PlanFeature): Promise<BillingPlanId> {
    const plan = await this.getPlanId(organizationId);
    if (!planHasFeature(plan, feature)) {
      throw new ForbiddenException(
        `Feature "${feature}" is not available on the ${plan} plan. Upgrade to unlock it.`,
      );
    }
    return plan;
  }

  async getWalletSummary(organizationId: string): Promise<CreditWalletSummary> {
    const plan = await this.getPlanId(organizationId);
    const wallet = await this.ensurePeriodGrant(organizationId, plan);
    const sub = await this.prisma.organizationSubscription.findUnique({
      where: { organizationId },
      select: { currentPeriodEnd: true },
    });

    const periodStart = this.periodStartDate(wallet.periodKey);
    const [usedAgg, lifetime] = await Promise.all([
      this.prisma.creditTransaction.aggregate({
        where: {
          organizationId,
          type: { in: [CreditTransactionType.COMMIT, CreditTransactionType.AI_SPEND] },
          createdAt: { gte: periodStart },
          amount: { lt: 0 },
        },
        _sum: { amount: true },
      }),
      this.lifetimeStats(organizationId),
    ]);

    const usedThisPeriod = Math.abs(usedAgg._sum.amount ?? 0);
    const nextRenewal =
      sub?.currentPeriodEnd?.toISOString() ??
      this.nextPeriodStart(wallet.periodKey).toISOString();

    return {
      balance: wallet.balance,
      reserved: wallet.reserved,
      available: wallet.balance,
      usedThisPeriod,
      periodKey: wallet.periodKey,
      monthlyGrant: PLAN_ENTITLEMENTS[plan].monthlyCreditGrant,
      plan,
      nextRenewal,
      ...lifetime,
    };
  }

  async getSummary(organizationId: string) {
    const wallet = await this.getWalletSummary(organizationId);
    const [dailyUsage, monthlyUsage, topConsumingActions] = await Promise.all([
      this.usageSeries(organizationId, 30, 'day'),
      this.usageSeries(organizationId, 12, 'month'),
      this.topConsumingActions(organizationId, wallet.periodKey),
    ]);

    return {
      ...wallet,
      dailyUsage,
      monthlyUsage,
      topConsumingActions,
      estimatedRemainingAds: {
        image: Math.floor(wallet.available / publishCreditCost('IMAGE')),
        video: Math.floor(wallet.available / publishCreditCost('VIDEO')),
      },
    };
  }

  async getHistory(
    organizationId: string,
    query: { from?: string; to?: string; type?: string; page?: number; limit?: number },
  ) {
    const page = Math.max(1, query.page ?? 1);
    const limit = Math.min(100, Math.max(1, query.limit ?? 25));
    const where: {
      organizationId: string;
      createdAt?: { gte?: Date; lte?: Date };
      type?: CreditTransactionType;
    } = { organizationId };

    if (query.from || query.to) {
      where.createdAt = {};
      if (query.from) where.createdAt.gte = new Date(query.from);
      if (query.to) where.createdAt.lte = new Date(query.to);
    }
    if (query.type && Object.values(CreditTransactionType).includes(query.type as CreditTransactionType)) {
      where.type = query.type as CreditTransactionType;
    }

    const [total, rows] = await Promise.all([
      this.prisma.creditTransaction.count({ where }),
      this.prisma.creditTransaction.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);

    return {
      total,
      page,
      limit,
      items: rows.map((row) => this.toTransactionView(row)),
    };
  }

  async adminAdjust(params: {
    organizationId: string;
    amount: number;
    reason: string;
    actorUserId: string;
  }) {
    if (params.amount === 0) {
      throw new BadRequestException('Amount must be non-zero');
    }
    await this.ensurePeriodGrant(params.organizationId);

    return this.prisma.$transaction(async (tx) => {
      const wallet = await tx.organizationCreditWallet.findUniqueOrThrow({
        where: { organizationId: params.organizationId },
      });
      if (params.amount < 0 && wallet.balance < Math.abs(params.amount)) {
        throw new BadRequestException('Insufficient balance for deduction');
      }
      const updated = await tx.organizationCreditWallet.update({
        where: { organizationId: params.organizationId },
        data: { balance: { increment: params.amount } },
      });
      await tx.creditTransaction.create({
        data: {
          organizationId: params.organizationId,
          type: CreditTransactionType.ADJUST,
          amount: params.amount,
          balanceAfter: updated.balance,
          reservedAfter: updated.reserved,
          idempotencyKey: `adjust:${params.organizationId}:${Date.now()}:${params.actorUserId}`,
          referenceType: 'ADMIN',
          referenceId: params.actorUserId,
          metadata: { reason: params.reason },
        },
      });
      return updated;
    });
  }

  estimatePublishCost(params: { images: number; videos: number; carousels?: number }) {
    const images = Math.max(0, params.images);
    const videos = Math.max(0, params.videos);
    const carousels = Math.max(0, params.carousels ?? 0);
    return {
      images,
      videos,
      carousels,
      imageCost: images * publishCreditCost('IMAGE'),
      videoCost: videos * publishCreditCost('VIDEO'),
      carouselCost: carousels * publishCreditCost('CAROUSEL'),
      total:
        images * publishCreditCost('IMAGE') +
        videos * publishCreditCost('VIDEO') +
        carousels * publishCreditCost('CAROUSEL'),
    };
  }

  getJobCreditStats(jobId: string, organizationId: string) {
    return this.prisma.creditTransaction
      .findMany({
        where: {
          organizationId,
          OR: [
            { referenceType: 'JOB', referenceId: jobId },
            {
              type: CreditTransactionType.COMMIT,
              metadata: { path: ['jobId'], equals: jobId },
            },
          ],
        },
        orderBy: { createdAt: 'asc' },
      })
      .then((rows) => {
        const reserve = rows.find((r) => r.type === CreditTransactionType.RESERVE);
        const commits = rows.filter((r) => r.type === CreditTransactionType.COMMIT);
        const refund = rows.find((r) => r.type === CreditTransactionType.REFUND);
        const reserved = reserve ? Math.abs(reserve.amount) : 0;
        const consumed = commits.reduce((s, c) => s + Math.abs(c.amount), 0);
        const refunded = refund ? Math.abs(refund.amount) : 0;
        return {
          estimated: reserved || consumed,
          reserved,
          consumed,
          refunded,
          transactions: rows.map((r) => this.toTransactionView(r)),
        };
      });
  }

  private periodStartDate(periodKey: string): Date {
    const [y, m] = periodKey.split('-').map(Number);
    return new Date(Date.UTC(y, (m || 1) - 1, 1));
  }

  private nextPeriodStart(periodKey: string): Date {
    const start = this.periodStartDate(periodKey);
    return new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1));
  }

  private async lifetimeStats(organizationId: string) {
    const rows = await this.prisma.creditTransaction.groupBy({
      by: ['type'],
      where: { organizationId },
      _sum: { amount: true },
    });
    const sumFor = (...types: CreditTransactionType[]) =>
      rows
        .filter((r) => types.includes(r.type))
        .reduce((s, r) => s + Math.abs(r._sum.amount ?? 0), 0);

    return {
      lifetimeUsed: sumFor(CreditTransactionType.COMMIT, CreditTransactionType.AI_SPEND),
      lifetimeGranted: sumFor(CreditTransactionType.GRANT),
      lifetimePurchased: 0, // top-ups not sold yet; reserved for future Polar products
      lifetimeRefunded: sumFor(CreditTransactionType.REFUND),
    };
  }

  private async usageSeries(
    organizationId: string,
    points: number,
    granularity: 'day' | 'month',
  ) {
    const since =
      granularity === 'day'
        ? new Date(Date.now() - points * 24 * 60 * 60 * 1000)
        : new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth() - (points - 1), 1));

    const rows = await this.prisma.creditTransaction.findMany({
      where: { organizationId, createdAt: { gte: since } },
      select: { type: true, amount: true, createdAt: true },
      orderBy: { createdAt: 'asc' },
    });

    const bucket = new Map<string, { used: number; granted: number; refunded: number }>();
    for (const row of rows) {
      const key =
        granularity === 'day'
          ? row.createdAt.toISOString().slice(0, 10)
          : row.createdAt.toISOString().slice(0, 7);
      const cur = bucket.get(key) ?? { used: 0, granted: 0, refunded: 0 };
      if (row.type === CreditTransactionType.COMMIT || row.type === CreditTransactionType.AI_SPEND) {
        cur.used += Math.abs(row.amount);
      } else if (row.type === CreditTransactionType.GRANT) {
        cur.granted += Math.abs(row.amount);
      } else if (row.type === CreditTransactionType.REFUND) {
        cur.refunded += Math.abs(row.amount);
      }
      bucket.set(key, cur);
    }

    return [...bucket.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, v]) => ({ date, ...v }));
  }

  private async topConsumingActions(organizationId: string, periodKey: string) {
    const since = this.periodStartDate(periodKey);
    const rows = await this.prisma.creditTransaction.findMany({
      where: {
        organizationId,
        createdAt: { gte: since },
        type: { in: [CreditTransactionType.COMMIT, CreditTransactionType.AI_SPEND] },
      },
      select: { type: true, amount: true, metadata: true, referenceType: true },
    });

    const map = new Map<string, number>();
    for (const row of rows) {
      const meta = row.metadata as { mediaType?: string; feature?: string; unitCost?: number } | null;
      let action = 'Other';
      if (row.type === CreditTransactionType.COMMIT) {
        action =
          meta?.mediaType === 'VIDEO'
            ? 'Video Ad Published'
            : meta?.mediaType === 'CAROUSEL'
              ? 'Carousel Published'
              : 'Image Ad Published';
      } else if (meta?.feature) {
        action = `AI: ${meta.feature}`;
      } else {
        action = 'AI Spend';
      }
      map.set(action, (map.get(action) ?? 0) + Math.abs(row.amount));
    }

    return [...map.entries()]
      .map(([action, credits]) => ({ action, credits }))
      .sort((a, b) => b.credits - a.credits)
      .slice(0, 8);
  }

  private toTransactionView(row: {
    id: string;
    type: CreditTransactionType;
    amount: number;
    balanceAfter: number;
    reservedAfter: number;
    referenceType: string | null;
    referenceId: string | null;
    metadata: unknown;
    createdAt: Date;
  }) {
    const meta = row.metadata as Record<string, unknown> | null;
    const { action, description } = this.describeTransaction(row.type, row.amount, meta);
    return {
      id: row.id,
      date: row.createdAt.toISOString(),
      type: row.type,
      action,
      description,
      amount: row.amount,
      balanceAfter: row.balanceAfter,
      reservedAfter: row.reservedAfter,
      status: 'completed' as const,
      referenceType: row.referenceType,
      referenceId: row.referenceId,
    };
  }

  private describeTransaction(
    type: CreditTransactionType,
    amount: number,
    meta: Record<string, unknown> | null,
  ) {
    switch (type) {
      case CreditTransactionType.GRANT:
        return {
          action: 'Monthly Grant',
          description: `Plan grant of ${Math.abs(amount)} credits`,
        };
      case CreditTransactionType.RESERVE:
        return {
          action: 'Credits Reserved',
          description: `Reserved ${Math.abs(amount)} credits for publish job`,
        };
      case CreditTransactionType.COMMIT: {
        const media = String(meta?.mediaType ?? 'IMAGE');
        const label =
          media === 'VIDEO' ? 'Video Ad Published' : media === 'CAROUSEL' ? 'Carousel Published' : 'Image Ad Published';
        return { action: label, description: `${label} (−${Math.abs(amount)} credits)` };
      }
      case CreditTransactionType.REFUND:
        return {
          action: 'Refund',
          description: `Returned ${Math.abs(amount)} unused reserved credits`,
        };
      case CreditTransactionType.AI_SPEND:
        return {
          action: 'AI Action',
          description: `AI ${String(meta?.feature ?? 'action')} (−${Math.abs(amount)} credits)`,
        };
      case CreditTransactionType.ADJUST:
        return {
          action: amount >= 0 ? 'Admin Grant' : 'Admin Deduction',
          description: String(meta?.reason ?? 'Manual balance adjustment'),
        };
      default:
        return { action: type, description: `${amount} credits` };
    }
  }

  /**
   * Ensure wallet exists and apply monthly grant when the period rolls (expires unused grant).
   */
  async ensurePeriodGrant(organizationId: string, planId?: BillingPlanId) {
    const plan = planId ?? (await this.getPlanId(organizationId));
    const periodKey = this.currentPeriodKey();
    const grant = PLAN_ENTITLEMENTS[plan].monthlyCreditGrant;

    return this.prisma.$transaction(async (tx) => {
      let wallet = await tx.organizationCreditWallet.findUnique({
        where: { organizationId },
      });

      if (!wallet) {
        wallet = await tx.organizationCreditWallet.create({
          data: {
            organizationId,
            balance: grant,
            reserved: 0,
            periodKey,
          },
        });
        await tx.creditTransaction.create({
          data: {
            organizationId,
            type: CreditTransactionType.GRANT,
            amount: grant,
            balanceAfter: grant,
            reservedAfter: 0,
            idempotencyKey: `grant:${organizationId}:${periodKey}`,
            referenceType: 'PERIOD_GRANT',
            referenceId: periodKey,
            metadata: { plan },
          },
        });
        return wallet;
      }

      if (wallet.periodKey === periodKey) {
        return wallet;
      }

      // Expire unused plan credits; keep in-flight reserved holds.
      const updated = await tx.organizationCreditWallet.update({
        where: { organizationId },
        data: { balance: grant, periodKey },
      });
      await tx.creditTransaction.create({
        data: {
          organizationId,
          type: CreditTransactionType.GRANT,
          amount: grant,
          balanceAfter: updated.balance,
          reservedAfter: updated.reserved,
          idempotencyKey: `grant:${organizationId}:${periodKey}`,
          referenceType: 'PERIOD_GRANT',
          referenceId: periodKey,
          metadata: { plan, previousPeriod: wallet.periodKey },
        },
      });
      return updated;
    });
  }

  /** Force a fresh grant after plan change (upgrade/downgrade). */
  async grantForPlanChange(organizationId: string, plan: BillingPlanId) {
    const periodKey = this.currentPeriodKey();
    const grant = PLAN_ENTITLEMENTS[plan].monthlyCreditGrant;
    return this.prisma.$transaction(async (tx) => {
      const wallet = await tx.organizationCreditWallet.upsert({
        where: { organizationId },
        create: { organizationId, balance: grant, reserved: 0, periodKey },
        update: { balance: grant, periodKey },
      });
      const key = `grant-plan:${organizationId}:${plan}:${periodKey}:${Date.now()}`;
      await tx.creditTransaction.create({
        data: {
          organizationId,
          type: CreditTransactionType.GRANT,
          amount: grant,
          balanceAfter: wallet.balance,
          reservedAfter: wallet.reserved,
          idempotencyKey: key,
          referenceType: 'PLAN_CHANGE',
          referenceId: plan,
          metadata: { plan },
        },
      });
      return wallet;
    });
  }

  async reserveForJob(params: {
    organizationId: string;
    jobId: string;
    creativeCount: number;
    mediaType: MediaType;
  }) {
    const plan = await this.getPlanId(params.organizationId);
    await this.assertFeature(params.organizationId, 'bulkPublish');

    const entitlements = PLAN_ENTITLEMENTS[plan];
    if (params.creativeCount > entitlements.maxCreativesPerJob) {
      throw new BadRequestException(
        `This plan allows at most ${entitlements.maxCreativesPerJob} creatives per job.`,
      );
    }

    const unit = publishCreditCost(this.mediaTypeToPublish(params.mediaType));
    const total = unit * params.creativeCount;
    const idempotencyKey = `reserve:job:${params.jobId}`;

    await this.ensurePeriodGrant(params.organizationId, plan);

    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.creditTransaction.findUnique({
        where: { idempotencyKey },
      });
      if (existing) {
        return { reserved: total, unitCost: unit, alreadyReserved: true };
      }

      const wallet = await tx.organizationCreditWallet.findUniqueOrThrow({
        where: { organizationId: params.organizationId },
      });
      if (wallet.balance < total) {
        throw new BadRequestException(
          `Insufficient credits: need ${total}, available ${wallet.balance}. Upgrade or wait for next monthly grant.`,
        );
      }

      const updated = await tx.organizationCreditWallet.update({
        where: { organizationId: params.organizationId },
        data: {
          balance: { decrement: total },
          reserved: { increment: total },
        },
      });

      await tx.creditTransaction.create({
        data: {
          organizationId: params.organizationId,
          type: CreditTransactionType.RESERVE,
          amount: -total,
          balanceAfter: updated.balance,
          reservedAfter: updated.reserved,
          idempotencyKey,
          referenceType: 'JOB',
          referenceId: params.jobId,
          metadata: {
            creativeCount: params.creativeCount,
            unitCost: unit,
            mediaType: params.mediaType,
          },
        },
      });

      return { reserved: total, unitCost: unit, alreadyReserved: false };
    });
  }

  private mediaTypeToPublish(mediaType: MediaType | string): 'IMAGE' | 'VIDEO' | 'CAROUSEL' {
    const t = String(mediaType).toUpperCase();
    if (t === 'VIDEO') return 'VIDEO';
    if (t === 'CAROUSEL') return 'CAROUSEL';
    return 'IMAGE';
  }

  async commitCreative(params: {
    organizationId: string;
    jobId: string;
    creativeGroupId: string;
    mediaType: MediaType;
  }) {
    const unit = publishCreditCost(this.mediaTypeToPublish(params.mediaType));
    const idempotencyKey = `commit:creative:${params.creativeGroupId}`;

    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.creditTransaction.findUnique({
        where: { idempotencyKey },
      });
      if (existing) return { committed: unit, alreadyCommitted: true };

      const wallet = await tx.organizationCreditWallet.findUnique({
        where: { organizationId: params.organizationId },
      });
      if (!wallet) {
        this.logger.warn(`commitCreative: no wallet for org ${params.organizationId}`);
        return { committed: 0, alreadyCommitted: false };
      }

      const release = Math.min(unit, wallet.reserved);
      const updated = await tx.organizationCreditWallet.update({
        where: { organizationId: params.organizationId },
        data: { reserved: { decrement: release } },
      });

      await tx.creditTransaction.create({
        data: {
          organizationId: params.organizationId,
          type: CreditTransactionType.COMMIT,
          amount: -release,
          balanceAfter: updated.balance,
          reservedAfter: updated.reserved,
          idempotencyKey,
          referenceType: 'CREATIVE_GROUP',
          referenceId: params.creativeGroupId,
          metadata: { jobId: params.jobId, unitCost: unit, mediaType: params.mediaType },
        },
      });

      return { committed: release, alreadyCommitted: false };
    });
  }

  async refundJobRemainder(params: { organizationId: string; jobId: string }) {
    const idempotencyKey = `refund:job:${params.jobId}`;

    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.creditTransaction.findUnique({
        where: { idempotencyKey },
      });
      if (existing) return { refunded: 0, alreadyRefunded: true };

      const reserveTx = await tx.creditTransaction.findUnique({
        where: { idempotencyKey: `reserve:job:${params.jobId}` },
      });
      if (!reserveTx) return { refunded: 0, alreadyRefunded: false };

      const reservedTotal = Math.abs(reserveTx.amount);
      const recentCommits = await tx.creditTransaction.findMany({
        where: {
          organizationId: params.organizationId,
          type: CreditTransactionType.COMMIT,
          referenceType: 'CREATIVE_GROUP',
          createdAt: { gte: reserveTx.createdAt },
        },
      });
      const committed = recentCommits
        .filter((c) => (c.metadata as { jobId?: string } | null)?.jobId === params.jobId)
        .reduce((sum, c) => sum + Math.abs(c.amount), 0);

      const refund = Math.max(0, reservedTotal - committed);
      const wallet = await tx.organizationCreditWallet.findUniqueOrThrow({
        where: { organizationId: params.organizationId },
      });

      if (refund === 0) {
        await tx.creditTransaction.create({
          data: {
            organizationId: params.organizationId,
            type: CreditTransactionType.REFUND,
            amount: 0,
            balanceAfter: wallet.balance,
            reservedAfter: wallet.reserved,
            idempotencyKey,
            referenceType: 'JOB',
            referenceId: params.jobId,
            metadata: { reservedTotal, committed, refund: 0 },
          },
        });
        return { refunded: 0, alreadyRefunded: false };
      }

      const release = Math.min(refund, wallet.reserved);
      const updated = await tx.organizationCreditWallet.update({
        where: { organizationId: params.organizationId },
        data: {
          balance: { increment: release },
          reserved: { decrement: release },
        },
      });

      await tx.creditTransaction.create({
        data: {
          organizationId: params.organizationId,
          type: CreditTransactionType.REFUND,
          amount: release,
          balanceAfter: updated.balance,
          reservedAfter: updated.reserved,
          idempotencyKey,
          referenceType: 'JOB',
          referenceId: params.jobId,
          metadata: { reservedTotal, committed, refund: release },
        },
      });

      return { refunded: release, alreadyRefunded: false };
    });
  }

  async spendAi(params: {
    organizationId: string;
    amount: number;
    feature: PlanFeature | string;
    idempotencyKey: string;
    referenceId?: string;
  }) {
    await this.ensurePeriodGrant(params.organizationId);

    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.creditTransaction.findUnique({
        where: { idempotencyKey: params.idempotencyKey },
      });
      if (existing) return { spent: 0, alreadySpent: true };

      const wallet = await tx.organizationCreditWallet.findUniqueOrThrow({
        where: { organizationId: params.organizationId },
      });
      if (wallet.balance < params.amount) {
        throw new BadRequestException(
          `Insufficient credits for AI action: need ${params.amount}, available ${wallet.balance}.`,
        );
      }

      const updated = await tx.organizationCreditWallet.update({
        where: { organizationId: params.organizationId },
        data: { balance: { decrement: params.amount } },
      });

      await tx.creditTransaction.create({
        data: {
          organizationId: params.organizationId,
          type: CreditTransactionType.AI_SPEND,
          amount: -params.amount,
          balanceAfter: updated.balance,
          reservedAfter: updated.reserved,
          idempotencyKey: params.idempotencyKey,
          referenceType: 'AI',
          referenceId: params.referenceId ?? params.feature,
          metadata: { feature: params.feature },
        },
      });

      return { spent: params.amount, alreadySpent: false };
    });
  }
}
