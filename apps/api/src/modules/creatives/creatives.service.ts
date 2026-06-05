import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import type { AuthUser } from '../../common/decorators/current-user.decorator';

@Injectable()
export class CreativesService {
  constructor(private prisma: PrismaService) {}

  async list(user: AuthUser, page = 1, limit = 50, metaAccountId?: string) {
    const orgId = user.orgId;
    const jobWhere: Record<string, unknown> = { organizationId: orgId };
    if (metaAccountId) jobWhere.metaAccountId = metaAccountId;
    const pageNum = Math.max(1, Number(page) || 1);
    const limitNum = Math.min(Math.max(1, Number(limit) || 50), 200);
    const skip = (pageNum - 1) * limitNum;

    const [items, total] = await Promise.all([
      this.prisma.creativeGroup.findMany({
        where: { organizationId: orgId, uploadJob: jobWhere },
        skip,
        take: limitNum,
        orderBy: { createdAt: 'desc' },
        include: {
          uploadJob: {
            select: { id: true, name: true, status: true, cta: true, publishStatus: true },
          },
          metaCreative: { select: { metaCreativeId: true, status: true, errorMessage: true } },
          metaAd: { select: { status: true, errorMessage: true } },
          assets: { select: { type: true, filename: true, uploadStatus: true } },
        },
      }),
      this.prisma.creativeGroup.count({
        where: { organizationId: orgId, uploadJob: jobWhere },
      }),
    ]);

    return { items, total, page: pageNum, limit: limitNum };
  }
}
