import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { CampaignSource, BudgetStrategy } from '@prisma/client';
import {
  CONVERSION_LOCATIONS,
  mapObjectiveToMeta,
  parseMetaApiError,
  resolveAdSetMetaParams,
  SPECIAL_AD_CATEGORIES,
  type CampaignObjectiveKey,
} from '@bulk-ads/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { MetaService } from '../meta/meta.service';
import { MetaApiService } from '../meta/meta-api.service';
import { MetaResourceReuseService } from '../meta/meta-resource-reuse.service';
import { parseOptionalMetaAccountDbId } from '../meta/meta-account-id.util';
import { CreateAdSetDto, CreateCampaignDto } from './dto/create-campaign.dto';

import type { AuthUser } from '../../common/decorators/current-user.decorator';

@Injectable()
export class CampaignsService {
  private readonly logger = new Logger(CampaignsService.name);

  constructor(
    private prisma: PrismaService,
    private metaService: MetaService,
    private metaApi: MetaApiService,
    private metaReuse: MetaResourceReuseService,
  ) {}

  async listAll(user: AuthUser, metaAccountDbId?: string) {
    const accountDbId = parseOptionalMetaAccountDbId(metaAccountDbId, this.logger, 'campaigns.list');
    const accounts = await this.metaService.listAccounts(user.orgId, user.id);
    const accountIds = accountDbId
      ? accounts.filter((a) => a.id === accountDbId).map((a) => a.id)
      : accounts.map((a) => a.id);

    return this.prisma.campaign.findMany({
      where: { organizationId: user.orgId, metaAccountId: { in: accountIds } },
      include: {
        metaAccount: { select: { accountName: true, metaAccountId: true } },
        _count: { select: { adSets: true, uploadJobs: true } },
      },
      orderBy: { updatedAt: 'desc' },
    });
  }

  async createCampaign(user: AuthUser, dto: CreateCampaignDto) {
    const account = await this.prisma.metaAccount.findFirst({
      where: { id: dto.metaAccountId, organizationId: user.orgId, userId: user.id, isActive: true },
    });
    if (!account) throw new NotFoundException('Meta account not found');

    const special = SPECIAL_AD_CATEGORIES.find((s) => s.value === dto.specialAdCategory);
    const metaObjective = mapObjectiveToMeta(dto.objective as CampaignObjectiveKey);
    const token = await this.metaService.getAccessToken(account.id, user.id);

    const existing = await this.metaReuse.findExistingCampaign(user.orgId, account.id, dto.name);
    if (existing) {
      return this.prisma.campaign.findUniqueOrThrow({ where: { id: existing.id } });
    }

    let created: { id: string };
    try {
      created = await this.metaApi.createCampaign(token, account.metaAccountId, {
        name: dto.name,
        objective: metaObjective,
        status: dto.status,
        specialAdCategories: special?.meta ? [...special.meta] : [],
        budgetStrategy: dto.budgetStrategy,
        isAdsetBudgetSharingEnabled: dto.isAdsetBudgetSharingEnabled ?? false,
        dailyBudget:
          dto.budgetStrategy === 'CBO' && dto.campaignDailyBudget != null
            ? Math.round(dto.campaignDailyBudget * 100)
            : undefined,
      });
    } catch (err) {
      const friendly = parseMetaApiError(err as Error);
      throw new BadRequestException(
        friendly.fix ? `${friendly.message} ${friendly.fix}` : friendly.message,
      );
    }

    return this.prisma.campaign.create({
      data: {
        organizationId: user.orgId,
        metaAccountId: account.id,
        metaCampaignId: created.id,
        name: dto.name,
        status: dto.status,
        objective: metaObjective,
        source: CampaignSource.PLATFORM,
        buyingType: 'AUCTION',
        budgetStrategy: dto.budgetStrategy as BudgetStrategy,
        specialAdCategory: dto.specialAdCategory,
        builderConfig: {
          uiObjective: dto.objective,
          isAdsetBudgetSharingEnabled: dto.isAdsetBudgetSharingEnabled ?? false,
          campaignDailyBudget: dto.campaignDailyBudget,
        },
        syncedAt: new Date(),
      },
      include: {
        metaAccount: { select: { accountName: true, metaAccountId: true } },
        _count: { select: { adSets: true, uploadJobs: true } },
      },
    });
  }

  async createAdSet(user: AuthUser, dto: CreateAdSetDto) {
    const campaign = await this.prisma.campaign.findFirst({
      where: { id: dto.campaignId, organizationId: user.orgId, metaAccount: { userId: user.id } },
      include: { metaAccount: true },
    });
    if (!campaign) {
      throw new NotFoundException('Campaign not found');
    }

    const conv = CONVERSION_LOCATIONS.find((c) => c.value === dto.conversionLocation);
    if (!conv) throw new BadRequestException('Invalid conversion location');

    const token = await this.metaService.getAccessToken(campaign.metaAccountId, user.id);
    const budgetCents = Math.round(dto.budgetAmount * 100);

    const targeting = this.buildTargeting(dto.builderConfig);
    const metaParams = resolveAdSetMetaParams({
      campaignObjective: campaign.objective,
      conversionLocation: dto.conversionLocation,
      pixelId: dto.pixelId,
      conversionEvent: dto.conversionEvent,
    });

    const minBudgetCents = 100;
    if (budgetCents < minBudgetCents) {
      throw new BadRequestException(
        `Daily/lifetime budget must be at least ${minBudgetCents / 100} in account currency.`,
      );
    }

    const existingAdSet = await this.metaReuse.findExistingAdSet(campaign.id, dto.name);
    if (existingAdSet) {
      return this.prisma.adSet.findUniqueOrThrow({ where: { id: existingAdSet.id } });
    }

    let created: { id: string };
    try {
      created = await this.metaApi.createAdSet(token, campaign.metaAccount.metaAccountId, {
        name: dto.name,
        campaignId: campaign.metaCampaignId,
        optimizationGoal: metaParams.optimizationGoal,
        destinationType: metaParams.destinationType,
        billingEvent: metaParams.billingEvent,
        status: 'PAUSED',
        dailyBudget: dto.budgetType === 'DAILY' ? budgetCents : undefined,
        lifetimeBudget: dto.budgetType === 'LIFETIME' ? budgetCents : undefined,
        targeting,
        promotedObject: metaParams.promotedObject,
        bidStrategy: 'LOWEST_COST_WITHOUT_CAP',
      });
    } catch (err) {
      const friendly = parseMetaApiError(err as Error);
      const detail = friendly.title ? `${friendly.title}: ${friendly.message}` : friendly.message;
      throw new BadRequestException(
        friendly.fix ? `${detail} — ${friendly.fix}` : detail,
      );
    }

    return this.prisma.adSet.create({
      data: {
        campaignId: campaign.id,
        metaAdSetId: created.id,
        name: dto.name,
        status: 'PAUSED',
        source: CampaignSource.PLATFORM,
        optimizationGoal: metaParams.optimizationGoal,
        destinationType: metaParams.destinationType ?? conv.destinationType,
        budgetType: dto.budgetType,
        budgetAmount: budgetCents,
        builderConfig: (dto.builderConfig ?? {}) as object,
      },
    });
  }

  async getPixels(user: AuthUser, metaAccountDbId: string) {
    const account = await this.prisma.metaAccount.findFirst({
      where: { id: metaAccountDbId, organizationId: user.orgId, userId: user.id, isActive: true },
    });
    if (!account) throw new NotFoundException('Meta account not found');
    const token = await this.metaService.getAccessToken(account.id, user.id);
    return this.metaApi.getPixels(token, account.metaAccountId);
  }

  async updateCampaign(user: AuthUser, campaignId: string, dto: { name?: string; status?: 'ACTIVE' | 'PAUSED'; dailyBudget?: number }) {
    const campaign = await this.prisma.campaign.findFirst({
      where: { id: campaignId, organizationId: user.orgId, metaAccount: { userId: user.id } },
      include: { metaAccount: true },
    });
    if (!campaign) throw new NotFoundException('Campaign not found');

    const token = await this.metaService.getAccessToken(campaign.metaAccountId, user.id);
    try {
      await this.metaApi.updateCampaign(token, campaign.metaCampaignId, {
        name: dto.name,
        status: dto.status,
        dailyBudget: dto.dailyBudget != null ? Math.round(dto.dailyBudget * 100) : undefined,
      });
    } catch (err) {
      const friendly = parseMetaApiError(err as Error);
      throw new BadRequestException(
        friendly.fix ? `${friendly.message} — ${friendly.fix}` : friendly.message,
      );
    }

    return this.prisma.campaign.update({
      where: { id: campaignId },
      data: {
        ...(dto.name ? { name: dto.name } : {}),
        ...(dto.status ? { status: dto.status } : {}),
        syncedAt: new Date(),
      },
    });
  }

  async updateAdSet(
    user: AuthUser,
    adSetId: string,
    dto: {
      name?: string;
      status?: 'ACTIVE' | 'PAUSED';
      budgetAmount?: number;
      budgetType?: 'DAILY' | 'LIFETIME';
    },
  ) {
    const adSet = await this.prisma.adSet.findFirst({
      where: { id: adSetId, campaign: { organizationId: user.orgId, metaAccount: { userId: user.id } } },
      include: { campaign: { include: { metaAccount: true } } },
    });
    if (!adSet) throw new NotFoundException('Ad set not found');

    const token = await this.metaService.getAccessToken(adSet.campaign.metaAccountId, user.id);
    const budgetCents = dto.budgetAmount != null ? Math.round(dto.budgetAmount * 100) : undefined;

    try {
      await this.metaApi.updateAdSet(token, adSet.metaAdSetId, {
        name: dto.name,
        status: dto.status,
        dailyBudget: dto.budgetType === 'DAILY' ? budgetCents : undefined,
        lifetimeBudget: dto.budgetType === 'LIFETIME' ? budgetCents : undefined,
      });
    } catch (err) {
      const friendly = parseMetaApiError(err as Error);
      throw new BadRequestException(
        friendly.fix ? `${friendly.message} — ${friendly.fix}` : friendly.message,
      );
    }

    return this.prisma.adSet.update({
      where: { id: adSetId },
      data: {
        ...(dto.name ? { name: dto.name } : {}),
        ...(dto.status ? { status: dto.status } : {}),
        ...(budgetCents != null ? { budgetAmount: budgetCents, budgetType: dto.budgetType } : {}),
        syncedAt: new Date(),
      },
    });
  }

  private buildTargeting(config?: Record<string, unknown>): Record<string, unknown> {
    const geo = (config?.locations as string[]) ?? ['US'];
    const ageMin = (config?.ageMin as number) ?? 18;
    const ageMax = (config?.ageMax as number) ?? 65;
    return {
      geo_locations: { countries: geo },
      age_min: ageMin,
      age_max: ageMax,
      targeting_automation: { advantage_audience: 1 },
    };
  }
}
