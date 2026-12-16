import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  validateWebsiteTrafficAdCompatibility,
  parseMetaApiError,
  type ObjectiveCompatibilityResult,
} from '@bulk-ads/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { MetaService } from './meta.service';
import { MetaApiService } from './meta-api.service';

@Injectable()
export class MetaObjectiveService {
  private readonly logger = new Logger(MetaObjectiveService.name);

  constructor(
    private prisma: PrismaService,
    private metaService: MetaService,
    private metaApi: MetaApiService,
  ) {}

  async validateCompatibility(
    organizationId: string,
    campaignId: string,
    adSetId: string,
    cta: string,
    destinationUrl: string,
    refreshFromMeta = true,
    userId?: string,
  ): Promise<ObjectiveCompatibilityResult> {
    const context = await this.resolveTargetingContext(
      organizationId,
      userId,
      campaignId,
      adSetId,
      refreshFromMeta,
    );
    return validateWebsiteTrafficAdCompatibility(context, { cta, destinationUrl });
  }

  async validateJob(
    organizationId: string,
    userId: string | undefined,
    job: {
      campaignId: string;
      adSetId: string;
      cta: string;
      destinationUrl: string;
    },
  ): Promise<ObjectiveCompatibilityResult> {
    return this.validateCompatibility(
      organizationId,
      job.campaignId,
      job.adSetId,
      job.cta,
      job.destinationUrl,
      true,
      userId,
    );
  }

  private async resolveTargetingContext(
    organizationId: string,
    userId: string | undefined,
    campaignDbId: string,
    adSetDbId: string,
    refreshFromMeta: boolean,
  ) {
    const campaign = await this.prisma.campaign.findFirst({
      where: { id: campaignDbId, organizationId, ...(userId ? { metaAccount: { userId } } : {}) },
      include: { metaAccount: true },
    });
    if (!campaign) {
      throw new NotFoundException('Campaign not found');
    }

    const adSet = await this.prisma.adSet.findFirst({
      where: { id: adSetDbId, campaignId: campaignDbId },
    });
    if (!adSet) throw new NotFoundException('Ad set not found');

    if (refreshFromMeta) {
      try {
        const accessToken = await this.metaService.getAccessToken(campaign.metaAccount.id, userId);
        const [liveCampaign, liveAdSet] = await Promise.all([
          this.metaApi.getCampaign(accessToken, campaign.metaCampaignId),
          this.metaApi.getAdSet(accessToken, adSet.metaAdSetId),
        ]);

        await this.prisma.campaign.update({
          where: { id: campaign.id },
          data: { objective: liveCampaign.objective ?? null, syncedAt: new Date() },
        });
        await this.prisma.adSet.update({
          where: { id: adSet.id },
          data: {
            optimizationGoal: liveAdSet.optimization_goal ?? null,
            destinationType: liveAdSet.destination_type ?? null,
            syncedAt: new Date(),
          },
        });

        return {
          campaignObjective: liveCampaign.objective ?? null,
          optimizationGoal: liveAdSet.optimization_goal ?? null,
          destinationType: liveAdSet.destination_type ?? null,
        };
      } catch (error) {
        if (error instanceof NotFoundException || error instanceof BadRequestException) {
          throw error;
        }
        const friendly = parseMetaApiError(error as Error);
        this.logger.warn(
          {
            campaignId: campaignDbId,
            adSetId: adSetDbId,
            err: friendly.message,
            code: friendly.code,
          },
          'Live Meta sync failed during objective validation — using cached data',
        );

        if (campaign.objective || adSet.optimizationGoal) {
          return {
            campaignObjective: campaign.objective,
            optimizationGoal: adSet.optimizationGoal,
            destinationType: adSet.destinationType,
          };
        }

        throw new BadRequestException(
          friendly.fix
            ? `${friendly.title}: ${friendly.message} — ${friendly.fix}`
            : `${friendly.title}: ${friendly.message}`,
        );
      }
    }

    return {
      campaignObjective: campaign.objective,
      optimizationGoal: adSet.optimizationGoal,
      destinationType: adSet.destinationType,
    };
  }
}
