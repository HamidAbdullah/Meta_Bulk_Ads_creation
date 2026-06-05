import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import type { AuthUser } from '../../common/decorators/current-user.decorator';

@Injectable()
export class MetricsService {
  constructor(private prisma: PrismaService) {}

  async getDashboard(user: AuthUser, metaAccountId?: string) {
    const orgId = user.orgId;
    const where: Record<string, unknown> = { organizationId: orgId };
    if (metaAccountId) where.metaAccountId = metaAccountId;

    const accountWhere: Record<string, unknown> = { organizationId: orgId };
    if (metaAccountId) accountWhere.id = metaAccountId;

    const fbWhere: Record<string, unknown> = { organizationId: orgId };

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
        where: { organizationId: orgId, ...(metaAccountId ? { metaAccountId } : {}) },
      }),
      this.prisma.adSet.count({
        where: { campaign: { organizationId: orgId, ...(metaAccountId ? { metaAccountId } : {}) } },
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
    const failedAds = adsSum._sum.failedAds ?? 0;
    const totalAds = (adsSum._sum.totalCreatives ?? 0) || 1;
    const successRate = Math.round((created / totalAds) * 100);

    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

    const jobs = await this.prisma.uploadJob.findMany({
      where: { ...where, createdAt: { gte: thirtyDaysAgo } },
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
      charts: { dailyUploads },
      recentActivity: recentJobs,
    };
  }
}
