import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { FacebookTokenStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { MetaApiService } from './meta-api.service';
import { MetaAssetSyncService } from './meta-asset-sync.service';
import { AuditService } from '../audit/audit.service';
import { ConnectTokenDto } from './dto/connect-token.dto';
import { TokenEncryptionService } from '../../common/services/token-encryption.service';
import { isMockMeta, isSystemTokenModeAllowed } from '../../config/local.config';
import { MetaAppCredentialsService } from './meta-app-credentials.service';
import { getMetaCreativePlacementMode } from '../../config/meta-creative.config';
import { requiresInstagramForPlacements } from '@bulk-ads/shared';
import type { PlacementCreativeInput } from './meta-creative.builder';
import { parseOptionalMetaAccountDbId } from './meta-account-id.util';

@Injectable()
export class MetaService {
  private readonly logger = new Logger(MetaService.name);

  constructor(
    private prisma: PrismaService,
    private metaApi: MetaApiService,
    private config: ConfigService,
    private audit: AuditService,
    private encryption: TokenEncryptionService,
    private assetSync: MetaAssetSyncService,
    private metaAppCredentials: MetaAppCredentialsService,
  ) {}

  /** Connect using a User access token (Graph API Explorer, Business Manager, etc.) */
  async connectWithAccessToken(organizationId: string, userId: string, dto: ConnectTokenDto) {
    let accessToken = dto.accessToken.trim();
    const appCredentials = await this.metaAppCredentials.resolveForUser(userId);
    await this.metaApi.validateAccessToken(accessToken, appCredentials);

    let expiresAt = new Date(Date.now() + 60 * 24 * 60 * 60 * 1000);
    if (!isMockMeta()) {
      try {
        const long = await this.metaApi.getLongLivedToken(accessToken, appCredentials);
        accessToken = long.accessToken;
        expiresAt = long.expiresIn
          ? new Date(Date.now() + long.expiresIn * 1000)
          : new Date(Date.now() + 60 * 24 * 60 * 60 * 1000);
      } catch {
        /* keep short-lived token */
      }
    }

    let accounts = await this.metaApi.getAdAccounts(accessToken, appCredentials);
    if (dto.adAccountId) {
      const target = dto.adAccountId.replace(/^act_/, '');
      accounts = accounts.filter((a) => a.id.replace(/^act_/, '') === target);
      if (!accounts.length) {
        throw new BadRequestException(`Ad account ${dto.adAccountId} not found for this token`);
      }
    }

    if (!accounts.length) {
      throw new BadRequestException(
        'No ad accounts found for this token. Grant ads_read or ads_management on the token.',
      );
    }

    const profile = await this.metaApi.getUserProfile(accessToken, appCredentials);
    const encrypted = this.encryption.encrypt(accessToken);
    const pictureUrl = profile.picture?.data?.url ?? null;

    await this.prisma.facebookAccount.updateMany({
      where: { organizationId },
      data: { isPrimary: false },
    });

    const fbAccount = await this.prisma.facebookAccount.upsert({
      where: {
        organizationId_facebookUserId: { organizationId, facebookUserId: profile.id },
      },
      update: {
        accessTokenEncrypted: encrypted,
        tokenExpiresAt: expiresAt,
        name: profile.name,
        email: profile.email,
        pictureUrl,
        tokenStatus: FacebookTokenStatus.ACTIVE,
        isPrimary: true,
        userId,
      },
      create: {
        organizationId,
        userId,
        facebookUserId: profile.id,
        name: profile.name,
        email: profile.email,
        pictureUrl,
        accessTokenEncrypted: encrypted,
        tokenExpiresAt: expiresAt,
        isPrimary: true,
      },
    });

    await this.assetSync.syncAllAssets(
      organizationId,
      userId,
      fbAccount.id,
      accessToken,
      expiresAt,
      profile.id,
    );

    const saved = await this.prisma.metaAccount.findMany({
      where: { organizationId, isActive: true, facebookAccountId: fbAccount.id },
      select: {
        id: true,
        metaAccountId: true,
        accountName: true,
        tokenExpiresAt: true,
      },
    });

    await this.audit.log({
      userId,
      action: 'META_CONNECT_TOKEN',
      resource: 'meta_account',
      metadata: {
        facebookUserId: profile.id,
        adAccountCount: saved.length,
        mock: isMockMeta(),
      },
    });

    return {
      connected: saved.length,
      accounts: saved,
      facebook: {
        id: fbAccount.id,
        facebookUserId: profile.id,
        name: profile.name ?? null,
        email: profile.email ?? null,
        pictureUrl,
        isPrimary: true,
      },
    };
  }

  async listFacebookAccounts(organizationId: string) {
    return this.prisma.facebookAccount.findMany({
      where: { organizationId, tokenStatus: { not: FacebookTokenStatus.REVOKED } },
      select: {
        id: true,
        facebookUserId: true,
        name: true,
        email: true,
        pictureUrl: true,
        tokenStatus: true,
        isPrimary: true,
        lastSyncedAt: true,
        tokenExpiresAt: true,
        _count: { select: { metaAdAccounts: true } },
      },
      orderBy: [{ isPrimary: 'desc' }, { updatedAt: 'desc' }],
    });
  }

  async activateFacebookAccount(organizationId: string, facebookAccountDbId: string) {
    const account = await this.prisma.facebookAccount.findFirst({
      where: { id: facebookAccountDbId, organizationId },
    });
    if (!account) {
      throw new NotFoundException('Facebook connection not found');
    }
    if (account.tokenStatus !== FacebookTokenStatus.ACTIVE) {
      throw new BadRequestException('This connection is expired. Add a new access token.');
    }

    await this.prisma.$transaction([
      this.prisma.facebookAccount.updateMany({
        where: { organizationId },
        data: { isPrimary: false },
      }),
      this.prisma.facebookAccount.update({
        where: { id: account.id },
        data: { isPrimary: true },
      }),
    ]);

    await this.audit.log({
      userId: account.userId,
      action: 'META_SWITCH_FACEBOOK',
      resource: 'facebook_account',
      metadata: { facebookAccountId: account.id, facebookUserId: account.facebookUserId },
    });

    return this.getConnectionOverview(organizationId);
  }

  async disconnectFacebookAccount(organizationId: string, facebookAccountDbId: string) {
    const account = await this.prisma.facebookAccount.findFirst({
      where: { id: facebookAccountDbId, organizationId },
    });
    if (!account) {
      throw new NotFoundException('Facebook connection not found');
    }

    const linkedMetaIds = await this.prisma.metaAccount.findMany({
      where: { facebookAccountId: account.id, organizationId },
      select: { id: true },
    });
    const linkedIds = linkedMetaIds.map((m) => m.id);

    await this.prisma.$transaction(async (tx) => {
      if (linkedIds.length) {
        await tx.metaAccount.updateMany({
          where: { id: { in: linkedIds } },
          data: { isActive: false },
        });
        await tx.organization.updateMany({
          where: { id: organizationId, selectedMetaAccountId: { in: linkedIds } },
          data: { selectedMetaAccountId: null },
        });
      }

      await tx.facebookAccount.update({
        where: { id: account.id },
        data: { tokenStatus: FacebookTokenStatus.REVOKED, isPrimary: false },
      });

      const nextPrimary = await tx.facebookAccount.findFirst({
        where: {
          organizationId,
          id: { not: account.id },
          tokenStatus: FacebookTokenStatus.ACTIVE,
        },
        orderBy: { updatedAt: 'desc' },
      });
      if (nextPrimary) {
        await tx.facebookAccount.update({
          where: { id: nextPrimary.id },
          data: { isPrimary: true },
        });
      }
    });

    await this.audit.log({
      userId: account.userId,
      action: 'META_DISCONNECT',
      resource: 'facebook_account',
      metadata: { facebookAccountId: account.id, facebookUserId: account.facebookUserId },
    });

    return this.getConnectionOverview(organizationId);
  }

  async listBusinesses(organizationId: string) {
    const facebook = await this.getPrimaryFacebookAccount(organizationId);
    if (!facebook) return [];
    return this.prisma.metaBusiness.findMany({
      where: { organizationId, facebookAccountId: facebook.id },
      orderBy: { name: 'asc' },
      select: {
        id: true,
        businessId: true,
        name: true,
        syncedAt: true,
      },
    });
  }

  getConnectionMode(): {
    mockMeta: boolean;
    oauthAvailable: boolean;
    systemTokenMode: boolean;
  } {
    return {
      mockMeta: isMockMeta(),
      oauthAvailable: Boolean(this.config.get('META_APP_ID') && this.config.get('META_APP_SECRET')),
      systemTokenMode: this.isSystemTokenMode(),
    };
  }

  getSystemAccessToken(): string | undefined {
    return this.config.get('META_SYSTEM_USER_ACCESS_TOKEN')?.trim() || undefined;
  }

  isSystemTokenMode(): boolean {
    return isSystemTokenModeAllowed() && Boolean(this.getSystemAccessToken());
  }

  async listAccounts(organizationId: string, userId: string) {
    const facebook = await this.getPrimaryFacebookAccount(organizationId);
    if (facebook?.tokenStatus === FacebookTokenStatus.ACTIVE) {
      try {
        const token = this.encryption.decrypt(facebook.accessTokenEncrypted);
        const expiresAt =
          facebook.tokenExpiresAt ?? new Date(Date.now() + 60 * 24 * 60 * 60 * 1000);
        await this.assetSync.syncAdAccountsFromApi(
          organizationId,
          userId,
          facebook.id,
          token,
          expiresAt,
          facebook.facebookUserId,
        );
      } catch (err) {
        this.logger.warn(
          { organizationId, err: (err as Error).message },
          'Live Meta ad account fetch failed; returning last synced list',
        );
      }
      return this.listAccountsFromDb(organizationId);
    }

    if (this.isSystemTokenMode()) {
      throw new BadRequestException(
        'System token mode is disabled for multi-tenant SaaS. Connect Facebook per organization.',
      );
    }

    return this.listAccountsFromDb(organizationId);
  }

  private async listAccountsFromDb(organizationId: string) {
    const org = await this.prisma.organization.findUnique({
      where: { id: organizationId },
      select: { selectedMetaAccountId: true },
    });

    const primaryFacebook = await this.getPrimaryFacebookAccount(organizationId);

    const all = await this.prisma.metaAccount.findMany({
      where: {
        organizationId,
        isActive: true,
        ...(primaryFacebook?.tokenStatus === FacebookTokenStatus.ACTIVE
          ? { facebookAccountId: primaryFacebook.id }
          : {}),
      },
      select: {
        id: true,
        metaAccountId: true,
        accountName: true,
        tokenExpiresAt: true,
        createdAt: true,
        facebookAccount: {
          select: { tokenStatus: true, name: true, pictureUrl: true },
        },
        metaAdAccount: { select: { isSelected: true } },
      },
      orderBy: { updatedAt: 'desc' },
    });

    const seen = new Set<string>();
    return all
      .filter((account) => {
        if (seen.has(account.metaAccountId)) return false;
        seen.add(account.metaAccountId);
        return true;
      })
      .map((account) => ({
        id: account.id,
        metaAccountId: account.metaAccountId,
        accountName: account.accountName,
        tokenExpiresAt: account.tokenExpiresAt,
        createdAt: account.createdAt,
        isSelected: account.id === org?.selectedMetaAccountId,
        tokenStatus: account.facebookAccount?.tokenStatus,
        facebookName: account.facebookAccount?.name,
      }));
  }

  async getConnectionOverview(organizationId: string) {
    const facebook = await this.getPrimaryFacebookAccount(organizationId);
    const selected = await this.getSelectedMetaAccount(organizationId);
    return {
      facebook: facebook
        ? {
            id: facebook.id,
            name: facebook.name,
            email: facebook.email,
            pictureUrl: facebook.pictureUrl,
            tokenStatus: facebook.tokenStatus,
            tokenExpiresAt: facebook.tokenExpiresAt,
            lastSyncedAt: facebook.lastSyncedAt,
            needsReconnect: facebook.tokenStatus !== FacebookTokenStatus.ACTIVE,
          }
        : null,
      selectedAdAccount: selected
        ? {
            id: selected.id,
            metaAccountId: selected.metaAccountId,
            accountName: selected.accountName,
          }
        : null,
    };
  }

  async listPages(organizationId: string, userId: string, metaAccountDbId?: string) {
    return this.listPagesForAdAccount(organizationId, userId, metaAccountDbId);
  }

  async listInstagram(organizationId: string, userId: string, metaAccountDbId?: string) {
    return this.listInstagramForAdAccount(organizationId, userId, metaAccountDbId);
  }

  /** Pages assigned to the ad account via GET act_{id}/promote_pages */
  async listPagesForAdAccount(
    organizationId: string,
    userId: string,
    metaAccountDbId?: string,
  ) {
    const dbId =
      parseOptionalMetaAccountDbId(metaAccountDbId, this.logger, 'meta.listPages') ??
      (await this.getSelectedMetaAccount(organizationId))?.id;
    if (!dbId) {
      this.logger.log('[Assets] No ad account selected — pages list empty');
      return [];
    }

    const account = await this.getAccountForOrg(organizationId, dbId);
    const accessToken = await this.getAccessToken(account.id);
    const credentials = await this.metaAppCredentials.resolveForUser(userId);
    const promotePages = await this.metaApi.listAdAccountPromotePages(
      accessToken,
      account.metaAccountId,
      credentials,
    );

    const facebook = await this.getPrimaryFacebookAccount(organizationId);
    if (!facebook) return [];

    const promoteIds = new Set(promotePages.map((p) => p.id));
    const staleSelected = await this.prisma.facebookPage.findMany({
      where: { facebookAccountId: facebook.id, isSelected: true },
    });
    for (const row of staleSelected) {
      if (!promoteIds.has(row.pageId)) {
        await this.prisma.facebookPage.update({
          where: { id: row.id },
          data: { isSelected: false },
        });
      }
    }

    const result = [];
    for (const page of promotePages) {
      const saved = await this.prisma.facebookPage.upsert({
        where: {
          facebookAccountId_pageId: { facebookAccountId: facebook.id, pageId: page.id },
        },
        update: { name: page.name ?? undefined, syncedAt: new Date() },
        create: {
          facebookAccountId: facebook.id,
          pageId: page.id,
          name: page.name ?? null,
          syncedAt: new Date(),
        },
      });
      result.push({
        id: saved.id,
        pageId: saved.pageId,
        name: saved.name,
        isSelected: saved.isSelected,
      });
    }

    this.logger.log(
      {
        tag: '[Assets]',
        account: account.accountName ?? account.metaAccountId,
        metaAccountDbId: dbId,
        pagesLoaded: result.length,
        pageNames: result.map((p) => p.name ?? p.pageId),
      },
      '[Assets] Loaded promote_pages for ad account',
    );

    return result.sort((a, b) => (a.name ?? a.pageId).localeCompare(b.name ?? b.pageId));
  }

  /** Instagram accounts assigned to the ad account via GET act_{id}/instagram_accounts */
  async listInstagramForAdAccount(
    organizationId: string,
    userId: string,
    metaAccountDbId?: string,
  ) {
    const dbId =
      parseOptionalMetaAccountDbId(metaAccountDbId, this.logger, 'meta.listInstagram') ??
      (await this.getSelectedMetaAccount(organizationId))?.id;
    if (!dbId) {
      this.logger.log('[Assets] No ad account selected — Instagram list empty');
      return [];
    }

    const account = await this.getAccountForOrg(organizationId, dbId);
    const accessToken = await this.getAccessToken(account.id);
    const credentials = await this.metaAppCredentials.resolveForUser(userId);
    const igAccounts = await this.metaApi.listAdAccountInstagramAccounts(
      accessToken,
      account.metaAccountId,
      credentials,
    );

    const facebook = await this.getPrimaryFacebookAccount(organizationId);
    if (!facebook) return [];

    const assignedIds = new Set(igAccounts.map((ig) => ig.id));
    const staleSelected = await this.prisma.instagramAccount.findMany({
      where: { facebookAccountId: facebook.id, isSelected: true },
    });
    for (const row of staleSelected) {
      if (!assignedIds.has(row.instagramId)) {
        await this.prisma.instagramAccount.update({
          where: { id: row.id },
          data: { isSelected: false },
        });
      }
    }

    const promotePages = await this.metaApi.listAdAccountPromotePages(
      accessToken,
      account.metaAccountId,
      credentials,
    );
    const defaultPageMetaId = promotePages[0]?.id ?? '';

    const result = [];
    for (const ig of igAccounts) {
      const existing = await this.prisma.instagramAccount.findUnique({
        where: {
          facebookAccountId_instagramId: { facebookAccountId: facebook.id, instagramId: ig.id },
        },
      });
      const saved = await this.prisma.instagramAccount.upsert({
        where: {
          facebookAccountId_instagramId: { facebookAccountId: facebook.id, instagramId: ig.id },
        },
        update: { username: ig.username ?? undefined, syncedAt: new Date() },
        create: {
          facebookAccountId: facebook.id,
          facebookPageId: existing?.facebookPageId ?? defaultPageMetaId,
          instagramId: ig.id,
          username: ig.username ?? null,
          syncedAt: new Date(),
        },
      });
      result.push({
        id: saved.id,
        instagramId: saved.instagramId,
        username: saved.username,
        isSelected: saved.isSelected,
      });
    }

    this.logger.log(
      {
        tag: '[Assets]',
        account: account.accountName ?? account.metaAccountId,
        metaAccountDbId: dbId,
        instagramLoaded: result.length,
        instagramUsernames: result.map((ig) => ig.username ?? ig.instagramId),
      },
      '[Assets] Loaded instagram_accounts for ad account',
    );

    return result.sort((a, b) =>
      (a.username ?? a.instagramId).localeCompare(b.username ?? b.instagramId),
    );
  }

  async selectAccount(
    organizationId: string,
    userId: string,
    metaAccountDbId: string,
    pageDbId?: string,
    instagramDbId?: string,
  ) {
    const org = await this.prisma.organization.findUnique({ where: { id: organizationId } });
    const accountChanged = org?.selectedMetaAccountId !== metaAccountDbId;

    this.logger.log(
      {
        organizationId,
        metaAccountDbId,
        pageDbId: pageDbId ?? null,
        instagramDbId: instagramDbId ?? null,
        accountChanged,
      },
      'selectAccount: persisting org default ad account',
    );

    if (accountChanged) {
      const facebook = await this.getPrimaryFacebookAccount(organizationId);
      if (facebook) {
        await this.assetSync.clearAssetSelections(facebook.id);
      }
    }

    const account = await this.assetSync.selectAdAccount(organizationId, metaAccountDbId);

    if (accountChanged && !pageDbId && !instagramDbId) {
      await this.autoSelectAccountAssets(organizationId, userId, metaAccountDbId);
    } else {
      if (pageDbId) await this.assetSync.selectPage(organizationId, pageDbId);
      if (instagramDbId) await this.assetSync.selectInstagram(organizationId, instagramDbId);
    }

    return account;
  }

  private async autoSelectAccountAssets(
    organizationId: string,
    userId: string,
    metaAccountDbId: string,
  ) {
    const pages = await this.listPagesForAdAccount(organizationId, userId, metaAccountDbId);
    if (pages.length === 1) {
      await this.assetSync.selectPage(organizationId, pages[0]!.id);
    }
    const instagram = await this.listInstagramForAdAccount(organizationId, userId, metaAccountDbId);
    if (instagram.length === 1) {
      await this.assetSync.selectInstagram(organizationId, instagram[0]!.id);
    }
    this.logger.log(
      {
        tag: '[Assets]',
        metaAccountDbId,
        autoPage: pages.length === 1 ? pages[0]?.name : null,
        autoInstagram: instagram.length === 1 ? instagram[0]?.username : null,
      },
      '[Assets] Auto-selected assets for ad account',
    );
  }

  async resyncAssets(organizationId: string, userId: string) {
    const facebook = await this.getPrimaryFacebookAccount(organizationId);
    if (!facebook) {
      throw new BadRequestException('No Facebook account connected. Sign in with Facebook first.');
    }
    if (facebook.tokenStatus !== FacebookTokenStatus.ACTIVE) {
      throw new BadRequestException('Facebook authorization expired. Please reconnect.');
    }
    const token = this.encryption.decrypt(facebook.accessTokenEncrypted);
    const expiresAt =
      facebook.tokenExpiresAt ?? new Date(Date.now() + 60 * 24 * 60 * 60 * 1000);
    return this.assetSync.syncAllAssets(
      organizationId,
      userId,
      facebook.id,
      token,
      expiresAt,
      facebook.facebookUserId,
    );
  }

  async getSelectedMetaAccount(organizationId: string) {
    const org = await this.prisma.organization.findUnique({
      where: { id: organizationId },
      include: { selectedMetaAccount: true },
    });
    if (org?.selectedMetaAccount) return org.selectedMetaAccount;
    return this.prisma.metaAccount.findFirst({
      where: { organizationId, isActive: true },
      orderBy: { updatedAt: 'desc' },
    });
  }

  /** @deprecated System token mode disabled for multi-tenant SaaS */
  async syncSystemMetaAccounts(_organizationId: string) {
    throw new BadRequestException(
      'System token mode is disabled for multi-tenant SaaS. Connect Facebook per organization.',
    );
  }

  async listCampaigns(organizationId: string, metaAccountDbId: string) {
    await this.getAccountForOrg(organizationId, metaAccountDbId);
    return this.prisma.campaign.findMany({
      where: { metaAccountId: metaAccountDbId, organizationId },
      select: { id: true, name: true, metaCampaignId: true, status: true, objective: true },
      orderBy: { name: 'asc' },
    });
  }

  async listAdSets(organizationId: string, campaignDbId: string) {
    const campaign = await this.prisma.campaign.findFirst({
      where: { id: campaignDbId, organizationId },
      include: { metaAccount: true },
    });
    if (!campaign) {
      throw new NotFoundException('Campaign not found');
    }
    return this.prisma.adSet.findMany({
      where: { campaignId: campaignDbId },
      select: {
        id: true,
        name: true,
        metaAdSetId: true,
        status: true,
        optimizationGoal: true,
        destinationType: true,
      },
      orderBy: { name: 'asc' },
    });
  }

  async syncCampaigns(organizationId: string, metaAccountId: string) {
    const account = await this.getAccountForOrg(organizationId, metaAccountId);
    const accessToken = await this.getAccessToken(account.id);
    const campaigns = await this.metaApi.getCampaigns(accessToken, account.metaAccountId);

    const results = [];
    for (const c of campaigns) {
      const record = await this.prisma.campaign.upsert({
        where: {
          metaAccountId_metaCampaignId: {
            metaAccountId: account.id,
            metaCampaignId: c.id,
          },
        },
        update: {
          name: c.name,
          status: c.status,
          objective: c.objective ?? null,
          syncedAt: new Date(),
          organizationId,
        },
        create: {
          organizationId,
          metaAccountId: account.id,
          metaCampaignId: c.id,
          name: c.name,
          status: c.status,
          objective: c.objective ?? null,
          syncedAt: new Date(),
        },
      });
      results.push(record);
    }
    return results;
  }

  async syncAdSets(organizationId: string, campaignId: string) {
    const campaign = await this.prisma.campaign.findFirst({
      where: { id: campaignId, organizationId },
      include: { metaAccount: true },
    });
    if (!campaign) {
      throw new NotFoundException('Campaign not found');
    }

    const accessToken = await this.getAccessToken(campaign.metaAccount.id);
    const adSets = await this.metaApi.getAdSets(accessToken, campaign.metaCampaignId);

    const results = [];
    for (const a of adSets) {
      const record = await this.prisma.adSet.upsert({
        where: { campaignId_metaAdSetId: { campaignId: campaign.id, metaAdSetId: a.id } },
        update: {
          name: a.name,
          status: a.status,
          optimizationGoal: a.optimization_goal ?? null,
          destinationType: a.destination_type ?? null,
          syncedAt: new Date(),
        },
        create: {
          campaignId: campaign.id,
          metaAdSetId: a.id,
          name: a.name,
          status: a.status,
          optimizationGoal: a.optimization_goal ?? null,
          destinationType: a.destination_type ?? null,
          syncedAt: new Date(),
        },
      });
      results.push(record);
    }
    return results;
  }

  async getAccessToken(metaAccountDbId: string): Promise<string> {
    const account = await this.prisma.metaAccount.findUnique({
      where: { id: metaAccountDbId },
      include: { facebookAccount: true },
    });
    if (!account) throw new NotFoundException('Meta account not found');

    const facebook =
      account.facebookAccount ??
      (await this.getPrimaryFacebookAccount(account.organizationId!));

    if (facebook) {
      if (facebook.tokenStatus !== FacebookTokenStatus.ACTIVE) {
        throw new BadRequestException(
          'Facebook authorization expired. Reconnect your account in Settings.',
        );
      }
      if (facebook.tokenExpiresAt && facebook.tokenExpiresAt < new Date()) {
        throw new BadRequestException('Meta token expired — reconnect required');
      }
      return this.encryption.decrypt(facebook.accessTokenEncrypted);
    }

    if (account.tokenExpiresAt && account.tokenExpiresAt < new Date()) {
      throw new BadRequestException('Meta token expired — reconnect required');
    }
    if (account.accessToken) {
      try {
        return this.encryption.decrypt(account.accessToken);
      } catch {
        return account.accessToken;
      }
    }

    if (this.isSystemTokenMode()) {
      const systemToken = this.getSystemAccessToken();
      if (systemToken) return systemToken;
    }

    throw new BadRequestException(
      'No Meta access token for this account. Reconnect Facebook or use Connect with access token on Meta connection.',
    );
  }

  async getPageId(organizationId?: string): Promise<string> {
    if (organizationId) {
      const page = await this.prisma.facebookPage.findFirst({
        where: { isSelected: true, facebookAccount: { organizationId } },
      });
      if (page) return page.pageId;
    }

    const pageId = this.config.get('META_PAGE_ID') ?? (isMockMeta() ? 'mock-page-id' : undefined);
    if (!pageId) {
      throw new BadRequestException(
        'No Facebook Page selected. Connect Facebook and select a Page, or set META_PAGE_ID in apps/api/.env',
      );
    }
    return pageId;
  }

  async resolveInstagramUserId(accessToken: string, organizationId?: string): Promise<string> {
    const configured = this.config.get('META_INSTAGRAM_USER_ID')?.trim();
    if (configured) return configured;

    if (organizationId) {
      const ig = await this.prisma.instagramAccount.findFirst({
        where: { isSelected: true, facebookAccount: { organizationId } },
      });
      if (ig) return ig.instagramId;
    }

    if (isMockMeta()) return 'mock-instagram-user-id';

    const pageId = await this.getPageId(organizationId);
    const ig = await this.metaApi.getInstagramBusinessAccount(accessToken, pageId);
    if (!ig?.id) {
      throw new BadRequestException(
        'Instagram account is not linked to your Facebook Page. Link Instagram in Meta Business Settings or reconnect Facebook.',
      );
    }
    return ig.id;
  }

  /** Resolves page/Instagram IDs and placement mode for bulk-upload ad creatives. */
  async buildUploadCreativeParams(
    accessToken: string,
    organizationId: string | undefined,
    fields: Omit<PlacementCreativeInput, 'pageId' | 'instagramUserId' | 'placementMode'> & {
      name: string;
    },
  ): Promise<PlacementCreativeInput & { name: string }> {
    const placementMode = getMetaCreativePlacementMode(this.config);
    const pageId = await this.getPageId(organizationId);
    const params: PlacementCreativeInput & { name: string } = {
      ...fields,
      pageId,
      placementMode,
    };
    if (requiresInstagramForPlacements(placementMode)) {
      params.instagramUserId = await this.resolveInstagramUserId(accessToken, organizationId);
    }
    return params;
  }

  async getInstagramStatus(accessToken?: string, userId?: string) {
    const pageId = this.config.get('META_PAGE_ID');
    const configured = Boolean(this.config.get('META_INSTAGRAM_USER_ID')?.trim());
    if (configured) {
      return {
        pageId,
        instagramUserId: this.config.get('META_INSTAGRAM_USER_ID'),
        source: 'env' as const,
        ready: true,
      };
    }
    if (!accessToken || !pageId || isMockMeta()) {
      return {
        pageId,
        instagramUserId: isMockMeta() ? 'mock-instagram-user-id' : null,
        source: 'mock' as const,
        ready: isMockMeta(),
      };
    }
    let credentials;
    if (userId) {
      try {
        credentials = await this.metaAppCredentials.resolveForUser(userId);
      } catch {
        credentials = this.metaAppCredentials.resolveFromEnv();
      }
    } else {
      credentials = this.metaAppCredentials.resolveFromEnv();
    }

    let ig: { id: string; username?: string } | null = null;
    try {
      ig = await this.metaApi.getInstagramBusinessAccount(accessToken, pageId, credentials);
    } catch {
      return {
        pageId,
        instagramUserId: null,
        source: 'page' as const,
        ready: false,
        message:
          'Could not load Instagram from Meta. Fix META_APP_SECRET (must match Firebase Facebook App ID) or set META_INSTAGRAM_USER_ID.',
      };
    }
    if (ig?.id) {
      return {
        pageId,
        instagramUserId: ig.id,
        instagramUsername: ig.username,
        source: 'page' as const,
        ready: true,
      };
    }
    return {
      pageId,
      instagramUserId: null,
      source: 'page' as const,
      ready: false,
      message:
        'Instagram account not found for this Page. Link Instagram in Meta Business Settings or set META_INSTAGRAM_USER_ID in apps/api/.env',
    };
  }

  private async ensureSystemMetaAccount(userId: string) {
    await this.syncSystemMetaAccounts(userId);
    const metaAccountId = await this.resolveSystemAdAccountId(this.getSystemAccessToken()!);
    const account = await this.prisma.metaAccount.findFirst({
      where: { userId, metaAccountId, isActive: true },
    });
    if (!account) {
      throw new BadRequestException(
        `Configured ad account ${metaAccountId} is not accessible with META_SYSTEM_USER_ACCESS_TOKEN`,
      );
    }
  }

  private async resolveSystemAdAccountId(systemToken: string): Promise<string> {
    const configured = this.config.get('META_AD_ACCOUNT_ID')?.trim()?.replace(/^act_/, '');
    if (configured) return configured;

    const credentials = this.metaAppCredentials.resolveFromEnv();
    const accounts = await this.metaApi.getAdAccounts(systemToken, credentials);
    if (accounts.length === 1) {
      return accounts[0].id.replace(/^act_/, '');
    }
    if (accounts.length > 1) {
      throw new BadRequestException(
        `Token has access to ${accounts.length} ad accounts. Set META_AD_ACCOUNT_ID in .env to the one you want to use.`,
      );
    }
    throw new BadRequestException('No ad accounts found for META_SYSTEM_USER_ACCESS_TOKEN');
  }

  async getCtaOptions(organizationId: string, metaAccountDbId: string) {
    const account = await this.getAccountForOrg(organizationId, metaAccountDbId);
    const token = await this.getAccessToken(account.id);
    return this.metaApi.getAccountCtaOptions(token, account.metaAccountId);
  }

  private async getPrimaryFacebookAccount(organizationId: string) {
    return this.prisma.facebookAccount.findFirst({
      where: { organizationId, isPrimary: true },
      orderBy: { updatedAt: 'desc' },
    });
  }

  private async getAccountForOrg(organizationId: string, id: string) {
    const account = await this.prisma.metaAccount.findFirst({
      where: { id, organizationId, isActive: true },
    });
    if (!account) throw new NotFoundException('Meta account not found');
    return account;
  }

  /** @deprecated use getAccountForOrg */
  private async getAccountForUser(userId: string, id: string) {
    const account = await this.prisma.metaAccount.findFirst({
      where: { id, userId, isActive: true },
    });
    if (!account) throw new NotFoundException('Meta account not found');
    return account;
  }
}
