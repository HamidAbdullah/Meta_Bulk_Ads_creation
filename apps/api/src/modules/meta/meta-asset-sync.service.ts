import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import {
  META_AUTH_ERROR_CODES,
  META_AUTH_MESSAGES,
  metaAuthMessageFromGraph,
} from '@bulk-ads/shared';
import { FacebookTokenStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { MetaApiService } from './meta-api.service';
import { MetaAppCredentialsService } from './meta-app-credentials.service';
import { TokenEncryptionService } from '../../common/services/token-encryption.service';
import { isMockMeta } from '../../config/local.config';

export interface MetaAssetSyncResult {
  adAccountCount: number;
  pageCount: number;
  instagramCount: number;
  businessCount: number;
  warnings: string[];
  userMessage?: { code: string; title: string; message: string; fix?: string };
}

@Injectable()
export class MetaAssetSyncService implements OnModuleInit {
  private readonly logger = new Logger(MetaAssetSyncService.name);
  private refreshTimer?: NodeJS.Timeout;

  constructor(
    private prisma: PrismaService,
    private metaApi: MetaApiService,
    private encryption: TokenEncryptionService,
    private metaAppCredentials: MetaAppCredentialsService,
  ) {}

  onModuleInit() {
    this.refreshTimer = setInterval(() => {
      void this.refreshExpiringTokens().catch((err) =>
        this.logger.warn({ err: (err as Error).message }, 'Periodic token refresh failed'),
      );
    }, 60 * 60 * 1000);
  }

  async refreshExpiringTokens() {
    const threshold = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    const accounts = await this.prisma.facebookAccount.findMany({
      where: {
        tokenStatus: FacebookTokenStatus.ACTIVE,
        tokenExpiresAt: { lte: threshold },
      },
    });
    for (const account of accounts) {
      try {
        const token = this.encryption.decrypt(account.accessTokenEncrypted);
        const refreshed = await this.metaApi.refreshLongLivedToken(token);
        const expiresAt = refreshed.expiresIn
          ? new Date(Date.now() + refreshed.expiresIn * 1000)
          : new Date(Date.now() + 60 * 24 * 60 * 60 * 1000);
        await this.prisma.facebookAccount.update({
          where: { id: account.id },
          data: {
            accessTokenEncrypted: this.encryption.encrypt(refreshed.accessToken),
            tokenExpiresAt: expiresAt,
            tokenStatus: FacebookTokenStatus.ACTIVE,
          },
        });
        await this.syncLegacyMetaAccounts(account.userId, account.id, refreshed.accessToken, expiresAt);
      } catch (err) {
        this.logger.warn({ accountId: account.id, err: (err as Error).message }, 'Token refresh failed');
        await this.prisma.facebookAccount.update({
          where: { id: account.id },
          data: { tokenStatus: FacebookTokenStatus.EXPIRED },
        });
      }
    }
  }

  async syncAllAssets(
    organizationId: string,
    userId: string,
    facebookAccountId: string,
    accessToken: string,
    tokenExpiresAt: Date,
    facebookUserId: string,
    profileHint?: { name?: string; email?: string; pictureUrl?: string },
  ): Promise<MetaAssetSyncResult> {
    const encrypted = this.encryption.encrypt(accessToken);
    const credentials = await this.metaAppCredentials.resolveForUser(userId);
    const warnings: string[] = [];

    try {
      const profile = await this.metaApi.getUserProfile(accessToken, credentials);
      await this.prisma.facebookAccount.update({
        where: { id: facebookAccountId },
        data: {
          name: profile.name ?? profileHint?.name,
          email: profile.email ?? profileHint?.email,
          pictureUrl: profile.picture?.data?.url ?? profileHint?.pictureUrl,
          accessTokenEncrypted: encrypted,
          tokenExpiresAt,
          tokenStatus: FacebookTokenStatus.ACTIVE,
          lastSyncedAt: new Date(),
        },
      });
    } catch (err) {
      warnings.push((err as Error).message);
      await this.prisma.facebookAccount.update({
        where: { id: facebookAccountId },
        data: {
          name: profileHint?.name,
          email: profileHint?.email,
          pictureUrl: profileHint?.pictureUrl,
          accessTokenEncrypted: encrypted,
          tokenExpiresAt,
          tokenStatus: FacebookTokenStatus.ACTIVE,
          lastSyncedAt: new Date(),
        },
      });
    }

    let adAccounts: Awaited<ReturnType<MetaApiService['getAdAccounts']>> = [];
    let pages: Awaited<ReturnType<MetaApiService['getFacebookPages']>> = [];
    let businesses: Awaited<ReturnType<MetaApiService['getBusinesses']>> = [];
    try {
      adAccounts = await this.syncAdAccountsFromApi(
        organizationId,
        userId,
        facebookAccountId,
        accessToken,
        tokenExpiresAt,
        facebookUserId,
        credentials,
      );
      pages = await this.metaApi.getFacebookPages(accessToken, credentials);
      businesses = await this.metaApi.getBusinesses(accessToken, credentials);
    } catch (err) {
      const raw = (err as Error).message;
      warnings.push(raw);
      const friendly = metaAuthMessageFromGraph(raw);
      if (friendly) {
        warnings.push(friendly.fix ? `${friendly.message} ${friendly.fix}` : friendly.message);
      }
    }
    let instagramCount = 0;

    for (const page of pages) {
      const savedPage = await this.prisma.facebookPage.upsert({
        where: {
          facebookAccountId_pageId: { facebookAccountId, pageId: page.id },
        },
        update: {
          name: page.name,
          category: page.category,
          accessTokenEncrypted: page.access_token
            ? this.encryption.encrypt(page.access_token)
            : undefined,
          syncedAt: new Date(),
        },
        create: {
          facebookAccountId,
          pageId: page.id,
          name: page.name,
          category: page.category,
          accessTokenEncrypted: page.access_token
            ? this.encryption.encrypt(page.access_token)
            : null,
          syncedAt: new Date(),
        },
      });

      const ig = await this.metaApi.getInstagramBusinessAccount(
        accessToken,
        page.id,
        credentials,
      );
      if (ig?.id) {
        instagramCount += 1;
        await this.prisma.instagramAccount.upsert({
          where: {
            facebookAccountId_instagramId: { facebookAccountId, instagramId: ig.id },
          },
          update: {
            username: ig.username,
            facebookPageId: page.id,
            syncedAt: new Date(),
          },
          create: {
            facebookAccountId,
            facebookPageId: page.id,
            instagramId: ig.id,
            username: ig.username,
            syncedAt: new Date(),
          },
        });
        if (!savedPage.isSelected) {
          const selectedPages = await this.prisma.facebookPage.count({
            where: { facebookAccountId, isSelected: true },
          });
          if (selectedPages === 0) {
            await this.prisma.facebookPage.update({
              where: { id: savedPage.id },
              data: { isSelected: true },
            });
            await this.prisma.instagramAccount.updateMany({
              where: { facebookAccountId, instagramId: ig.id },
              data: { isSelected: true },
            });
          }
        }
      }
    }

    const org = await this.prisma.organization.findUnique({
      where: { id: organizationId },
      select: { selectedMetaAccountId: true },
    });
    if (!org?.selectedMetaAccountId && adAccounts.length > 0) {
      const firstMetaAdAccountId = adAccounts[0].id.replace(/^act_/, '');
      const metaAccount = await this.prisma.metaAccount.findFirst({
        where: { organizationId, metaAccountId: firstMetaAdAccountId },
      });
      if (metaAccount) {
        await this.selectAdAccount(organizationId, metaAccount.id);
      }
    }

    for (const biz of businesses) {
      await this.prisma.metaBusiness.upsert({
        where: {
          facebookAccountId_businessId: { facebookAccountId, businessId: biz.id },
        },
        update: { name: biz.name, syncedAt: new Date(), organizationId },
        create: {
          organizationId,
          userId,
          facebookAccountId,
          businessId: biz.id,
          name: biz.name,
          syncedAt: new Date(),
        },
      });
    }

    const selectedOrg = await this.prisma.organization.findUnique({
      where: { id: organizationId },
      select: { selectedMetaAccountId: true },
    });
    if (selectedOrg?.selectedMetaAccountId) {
      const selectedStillActive = await this.prisma.metaAccount.findFirst({
        where: { id: selectedOrg.selectedMetaAccountId, organizationId, isActive: true },
      });
      if (!selectedStillActive) {
        await this.prisma.organization.update({
          where: { id: organizationId },
          data: { selectedMetaAccountId: null },
        });
      }
    }

    const result: MetaAssetSyncResult = {
      adAccountCount: adAccounts.length,
      pageCount: pages.length,
      instagramCount,
      businessCount: businesses.length,
      warnings,
    };

    if (adAccounts.length === 0) {
      const credsHint = warnings.some(
        (w) => w.includes('appsecret_proof') || w.includes('META_APP_SECRET'),
      );
      result.userMessage = credsHint
        ? META_AUTH_MESSAGES[META_AUTH_ERROR_CODES.APP_CREDENTIALS_MISMATCH]
        : META_AUTH_MESSAGES[META_AUTH_ERROR_CODES.NO_AD_ACCOUNTS];
    }

    return result;
  }

  async selectAdAccount(organizationId: string, metaAccountDbId: string) {
    const account = await this.prisma.metaAccount.findFirst({
      where: { id: metaAccountDbId, organizationId, isActive: true },
      include: { metaAdAccount: true },
    });
    if (!account) throw new Error('Meta account not found');

    if (account.facebookAccountId) {
      await this.prisma.metaAdAccount.updateMany({
        where: { facebookAccountId: account.facebookAccountId },
        data: { isSelected: false },
      });
      if (account.metaAdAccountDbId) {
        await this.prisma.metaAdAccount.update({
          where: { id: account.metaAdAccountDbId },
          data: { isSelected: true },
        });
      }
    }

    await this.prisma.organization.update({
      where: { id: organizationId },
      data: { selectedMetaAccountId: metaAccountDbId },
    });

    return account;
  }

  async selectPage(organizationId: string, pageDbId: string) {
    const page = await this.prisma.facebookPage.findFirst({
      where: { id: pageDbId, facebookAccount: { organizationId } },
    });
    if (!page) throw new Error('Page not found');

    await this.prisma.facebookPage.updateMany({
      where: { facebookAccountId: page.facebookAccountId },
      data: { isSelected: false },
    });
    await this.prisma.facebookPage.update({
      where: { id: pageDbId },
      data: { isSelected: true },
    });
    return page;
  }

  /**
   * Fetch ad accounts live from Meta Graph API, upsert DB ids for FK references,
   * and deactivate any accounts Meta no longer returns (revoked/disabled access).
   */
  async syncAdAccountsFromApi(
    organizationId: string,
    userId: string,
    facebookAccountId: string,
    accessToken: string,
    tokenExpiresAt: Date,
    facebookUserId: string,
    credentials?: Awaited<ReturnType<MetaAppCredentialsService['resolveForUser']>>,
  ) {
    const encrypted = this.encryption.encrypt(accessToken);
    const creds = credentials ?? (await this.metaAppCredentials.resolveForUser(userId));
    const remote = await this.metaApi.getAdAccounts(accessToken, creds);
    const adAccounts = remote.filter(
      (ad) => ad.account_status == null || ad.account_status === 1,
    );

    for (const ad of adAccounts) {
      const metaAdAccountId = ad.id.replace(/^act_/, '');
      const metaAd = await this.prisma.metaAdAccount.upsert({
        where: {
          facebookAccountId_metaAdAccountId: { facebookAccountId, metaAdAccountId },
        },
        update: {
          name: ad.name,
          accountStatus: ad.account_status ?? null,
          syncedAt: new Date(),
        },
        create: {
          facebookAccountId,
          metaAdAccountId,
          name: ad.name,
          accountStatus: ad.account_status ?? null,
          syncedAt: new Date(),
        },
      });

      await this.prisma.metaAccount.upsert({
        where: { organizationId_metaAccountId: { organizationId, metaAccountId: metaAdAccountId } },
        update: {
          accountName: ad.name,
          accessToken: encrypted,
          tokenExpiresAt,
          isActive: true,
          facebookAccountId,
          metaAdAccountDbId: metaAd.id,
          metaUserId: facebookUserId,
          userId,
        },
        create: {
          organizationId,
          userId,
          metaUserId: facebookUserId,
          metaAccountId: metaAdAccountId,
          accountName: ad.name,
          accessToken: encrypted,
          tokenExpiresAt,
          facebookAccountId,
          metaAdAccountDbId: metaAd.id,
        },
      });
    }

    const syncedMetaAccountIds = adAccounts.map((ad) => ad.id.replace(/^act_/, ''));

    await this.prisma.metaAccount.updateMany({
      where: {
        organizationId,
        facebookAccountId,
        isActive: true,
        ...(syncedMetaAccountIds.length > 0
          ? { metaAccountId: { notIn: syncedMetaAccountIds } }
          : {}),
      },
      data: { isActive: false },
    });

    const primaryFacebook = await this.prisma.facebookAccount.findFirst({
      where: { organizationId, isPrimary: true },
    });
    if (primaryFacebook?.id === facebookAccountId) {
      await this.prisma.metaAccount.updateMany({
        where: {
          organizationId,
          isActive: true,
          facebookAccountId: { not: facebookAccountId },
        },
        data: { isActive: false },
      });
    }

    if (!isMockMeta()) {
      await this.prisma.metaAccount.updateMany({
        where: { organizationId, metaAccountId: 'demo-account' },
        data: { isActive: false },
      });
    }

    return adAccounts;
  }

  private async syncLegacyMetaAccounts(
    userId: string,
    facebookAccountId: string,
    accessToken: string,
    tokenExpiresAt: Date,
  ) {
    const encrypted = this.encryption.encrypt(accessToken);
    await this.prisma.metaAccount.updateMany({
      where: { userId, facebookAccountId },
      data: { accessToken: encrypted, tokenExpiresAt },
    });
  }
}
