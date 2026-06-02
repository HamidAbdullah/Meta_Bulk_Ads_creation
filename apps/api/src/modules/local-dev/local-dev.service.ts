import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { isLocalDev, isMockMeta } from '../../config/local.config';

@Injectable()
export class LocalDevService implements OnModuleInit {
  private readonly logger = new Logger(LocalDevService.name);

  constructor(private prisma: PrismaService) {}

  async onModuleInit() {
    if (!isLocalDev() || !isMockMeta()) return;
    const admin = await this.prisma.user.findUnique({ where: { email: 'admin@bulkads.local' } });
    if (!admin) return;
    await this.ensureDemoMetaData(admin.id);
    this.logger.log('Local dev mode: demo Meta account ready (no real API calls)');
  }

  async ensureDemoMetaData(userId: string) {
    const existing = await this.prisma.metaAccount.findFirst({ where: { userId } });
    if (existing) return existing;

    const account = await this.prisma.metaAccount.create({
      data: {
        userId,
        metaUserId: 'demo-user',
        metaAccountId: 'demo-account',
        accountName: 'Demo Ad Account (Local)',
        accessToken: 'demo-token',
        tokenExpiresAt: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000),
      },
    });

    const campaign = await this.prisma.campaign.create({
      data: {
        metaAccountId: account.id,
        metaCampaignId: 'demo-campaign-1',
        name: 'Demo Campaign',
        status: 'ACTIVE',
      },
    });

    await this.prisma.adSet.create({
      data: {
        campaignId: campaign.id,
        metaAdSetId: 'demo-adset-1',
        name: 'Demo Ad Set',
        status: 'ACTIVE',
      },
    });

    return account;
  }
}
