import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../prisma/prisma.service';

export type MetaReuseStrategy = 'none' | 'name_match';

@Injectable()
export class MetaResourceReuseService {
  private readonly campaignStrategy: MetaReuseStrategy;
  private readonly adSetStrategy: MetaReuseStrategy;

  constructor(
    private prisma: PrismaService,
    config: ConfigService,
  ) {
    this.campaignStrategy = (config.get('META_CAMPAIGN_REUSE_STRATEGY', 'name_match') as MetaReuseStrategy) || 'name_match';
    this.adSetStrategy = (config.get('META_ADSET_REUSE_STRATEGY', 'name_match') as MetaReuseStrategy) || 'name_match';
  }

  async findExistingCampaign(
    organizationId: string,
    metaAccountDbId: string,
    name: string,
  ): Promise<{ id: string; metaCampaignId: string } | null> {
    if (this.campaignStrategy === 'none') return null;
    const existing = await this.prisma.campaign.findFirst({
      where: { organizationId, metaAccountId: metaAccountDbId, name },
      select: { id: true, metaCampaignId: true },
    });
    return existing?.metaCampaignId ? existing : null;
  }

  async findExistingAdSet(
    campaignId: string,
    name: string,
  ): Promise<{ id: string; metaAdSetId: string } | null> {
    if (this.adSetStrategy === 'none') return null;
    const existing = await this.prisma.adSet.findFirst({
      where: { campaignId, name },
      select: { id: true, metaAdSetId: true },
    });
    return existing?.metaAdSetId ? existing : null;
  }
}
