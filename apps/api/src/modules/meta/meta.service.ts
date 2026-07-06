import { BadRequestException, HttpStatus, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { FacebookTokenStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { MetaApiService } from './meta-api.service';
import { MetaAssetSyncService } from './meta-asset-sync.service';
import { AuditService } from '../audit/audit.service';
import { ConnectTokenDto } from './dto/connect-token.dto';
import { TokenEncryptionService } from '../../common/services/token-encryption.service';
import { isMockMeta } from '../../config/local.config';
import { getMetaCreativePlacementMode } from '../../config/meta-creative.config';
import {
  META_AUTH_ERROR_CODES,
  META_BYOT_REQUIRED_SCOPES,
  requiresInstagramForPlacements,
} from '@bulk-ads/shared';
import type { PlacementCreativeInput } from './meta-creative.builder';
import { parseOptionalMetaAccountDbId } from './meta-account-id.util';
import { metaConnectException } from './meta-api.exception';

interface ManualTokenPreflight {
  profile: Awaited<ReturnType<MetaApiService['getUserProfile']>>;
  adAccounts: Awaited<ReturnType<MetaApiService['getAdAccounts']>>;
  pages: Awaited<ReturnType<MetaApiService['getFacebookPages']>>;
  instagramAccounts: Array<{ pageId: string; id: string; username?: string }>;
  businesses: Awaited<ReturnType<MetaApiService['getBusinesses']>>;
  grantedScopes: string[];
  warnings: string[];
}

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
  ) {}

  /** Connect using a User access token (Graph API Explorer, Business Manager, etc.) */
  async connectWithAccessToken(organizationId: string, userId: string, dto: ConnectTokenDto) {
    const accessToken = dto.accessToken.trim();
    const preflight = await this.preflightManualAccessToken(accessToken, dto.adAccountId);

    const missingRequired = META_BYOT_REQUIRED_SCOPES.filter(
      (s) => !preflight.grantedScopes.includes(s),
    );
    if (missingRequired.length > 0) {
      throw metaConnectException(
        HttpStatus.FORBIDDEN,
        META_AUTH_ERROR_CODES.PERMISSION_MISSING,
        `Missing required permissions: ${missingRequired.join(', ')}.`,
        {
          step: 'me/permissions',
          missingScopes: missingRequired,
          grantedScopes: preflight.grantedScopes,
          fix: `Regenerate token with: ${META_BYOT_REQUIRED_SCOPES.join(', ')}.`,
        },
      );
    }

    if (preflight.adAccounts.length === 0) {
      throw metaConnectException(
        HttpStatus.NOT_FOUND,
        META_AUTH_ERROR_CODES.NO_AD_ACCOUNTS,
        'No ad accounts were found for this token.',
        {
          step: 'me/adaccounts',
          grantedScopes: preflight.grantedScopes,
          fix: 'Use a token from a user with ad account access and ads_read permission.',
        },
      );
    }

    const expiresAt: Date | null = dto.tokenExpiresAt ? new Date(dto.tokenExpiresAt) : null;
    const scopesCsv = preflight.grantedScopes.join(',');
    const now = new Date();

    let accounts = preflight.adAccounts;
    if (dto.adAccountId) {
      const target = dto.adAccountId.replace(/^act_/, '');
      accounts = accounts.filter((a) => a.id.replace(/^act_/, '') === target);
      if (!accounts.length) {
        throw metaConnectException(
          HttpStatus.NOT_FOUND,
          META_AUTH_ERROR_CODES.ACCOUNT_NOT_AUTHORIZED,
          `Ad account ${dto.adAccountId} was not found for this token.`,
          {
            step: 'me/adaccounts',
            requestedAdAccountId: target,
            visibleAdAccountIds: preflight.adAccounts.map((a) => a.id.replace(/^act_/, '')),
          },
        );
      }
    }

    const profile = preflight.profile;
    const encrypted = this.encryption.encrypt(accessToken);
    const pictureUrl = profile.picture?.data?.url ?? null;

    await this.prisma.facebookAccount.updateMany({
      where: { organizationId, userId },
      data: { isPrimary: false },
    });

    const fbAccount = await this.prisma.facebookAccount.upsert({
      where: {
        organizationId_userId_facebookUserId: { organizationId, userId, facebookUserId: profile.id },
      },
      update: {
        accessTokenEncrypted: encrypted,
        tokenExpiresAt: expiresAt,
        scopes: scopesCsv,
        lastSyncedAt: now,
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
        scopes: scopesCsv,
        lastSyncedAt: now,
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
      {
        name: profile.name,
        email: profile.email,
        pictureUrl: pictureUrl ?? undefined,
      },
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
        pageCount: preflight.pages.length,
        instagramCount: preflight.instagramAccounts.length,
        businessCount: preflight.businesses.length,
        grantedScopes: preflight.grantedScopes,
        warnings: preflight.warnings,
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
        scopes: preflight.grantedScopes,
        lastSyncedAt: now.toISOString(),
        tokenExpiresAt: expiresAt?.toISOString() ?? null,
      },
    };
  }

  private async preflightManualAccessToken(
    accessToken: string,
    requestedAdAccountId?: string,
  ): Promise<ManualTokenPreflight> {
    const warnings: string[] = [];
    const profile = await this.metaApi.getUserProfile(accessToken);
    const grantedScopes = await this.resolveGrantedScopes(accessToken, warnings);

    let adAccounts: ManualTokenPreflight['adAccounts'] = [];
    try {
      adAccounts = await this.metaApi.getAdAccounts(accessToken);
    } catch (err) {
      warnings.push(`Ad accounts sync skipped: ${(err as Error).message}`);
    }

    if (requestedAdAccountId?.trim()) {
      const target = requestedAdAccountId.replace(/^act_/, '').trim();
      adAccounts = adAccounts.filter((account) => account.id.replace(/^act_/, '') === target);
      if (!adAccounts.length) {
        throw metaConnectException(
          HttpStatus.NOT_FOUND,
          META_AUTH_ERROR_CODES.ACCOUNT_NOT_AUTHORIZED,
          `Ad account ${requestedAdAccountId} was not found for this token.`,
          {
            step: 'me/adaccounts',
            requestedAdAccountId: target,
          },
        );
      }
    }

    let pages: ManualTokenPreflight['pages'] = [];
    try {
      pages = await this.metaApi.getFacebookPages(accessToken);
    } catch (err) {
      warnings.push(`Pages sync skipped: ${(err as Error).message}`);
    }

    let businesses: ManualTokenPreflight['businesses'] = [];
    try {
      businesses = await this.metaApi.getBusinesses(accessToken);
    } catch (err) {
      warnings.push(`Business Managers sync skipped: ${(err as Error).message}`);
    }

    const instagramAccounts: ManualTokenPreflight['instagramAccounts'] = [];
    for (const page of pages) {
      try {
        const instagram = await this.metaApi.getInstagramBusinessAccountStrict(accessToken, page.id);
        if (instagram?.id) {
          instagramAccounts.push({ pageId: page.id, ...instagram });
        }
      } catch (err) {
        warnings.push(`Instagram sync skipped for page ${page.id}: ${(err as Error).message}`);
      }
    }

    return { profile, adAccounts, pages, instagramAccounts, businesses, grantedScopes, warnings };
  }

  private async resolveGrantedScopes(
    accessToken: string,
    warnings: string[],
  ): Promise<string[]> {
    const granted = new Set<string>();
    try {
      const permissions = await this.metaApi.getGrantedPermissions(accessToken);
      for (const permission of permissions) {
        if (permission.status === 'granted') {
          granted.add(permission.permission);
        }
      }
    } catch (err) {
      warnings.push(`Permissions check skipped: ${(err as Error).message}`);
    }

    return [...granted].sort();
  }

  async listFacebookAccounts(organizationId: string, userId: string) {
    return this.prisma.facebookAccount.findMany({
      where: { organizationId, userId, tokenStatus: { not: FacebookTokenStatus.REVOKED } },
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
        scopes: true,
        _count: { select: { metaAdAccounts: true } },
      },
      orderBy: [{ isPrimary: 'desc' }, { updatedAt: 'desc' }],
    });
  }

  async activateFacebookAccount(organizationId: string, userId: string, facebookAccountDbId: string) {
    const account = await this.prisma.facebookAccount.findFirst({
      where: { id: facebookAccountDbId, organizationId, userId },
    });
    if (!account) {
      throw new NotFoundException('Facebook connection not found');
    }
    if (account.tokenStatus !== FacebookTokenStatus.ACTIVE) {
      throw new BadRequestException('This connection is expired. Add a new access token.');
    }

    await this.prisma.$transaction([
      this.prisma.facebookAccount.updateMany({
        where: { organizationId, userId },
        data: { isPrimary: false },
      }),
      this.prisma.facebookAccount.update({
        where: { id: account.id },
        data: { isPrimary: true },
      }),
    ]);

    const org = await this.prisma.organization.findUnique({
      where: { id: organizationId },
      select: { selectedMetaAccountId: true },
    });
    if (org?.selectedMetaAccountId) {
      const selectedMeta = await this.prisma.metaAccount.findFirst({
        where: { id: org.selectedMetaAccountId, organizationId, userId },
        select: { facebookAccountId: true },
      });
      if (selectedMeta && selectedMeta.facebookAccountId !== account.id) {
        await this.prisma.organization.update({
          where: { id: organizationId },
          data: { selectedMetaAccountId: null },
        });
      }
    }

    try {
      const token = this.encryption.decrypt(account.accessTokenEncrypted);
      await this.touchValidatedToken(account.id, token);
    } catch {
      throw new BadRequestException('Stored token is no longer valid. Paste a new access token.');
    }

    await this.audit.log({
      userId: account.userId,
      action: 'META_SWITCH_FACEBOOK',
      resource: 'facebook_account',
      metadata: { facebookAccountId: account.id, facebookUserId: account.facebookUserId },
    });

    return this.getConnectionOverview(organizationId, userId);
  }

  async disconnectFacebookAccount(organizationId: string, userId: string, facebookAccountDbId: string) {
    const account = await this.prisma.facebookAccount.findFirst({
      where: { id: facebookAccountDbId, organizationId, userId },
    });
    if (!account) {
      throw new NotFoundException('Facebook connection not found');
    }

    const linkedMetaIds = await this.prisma.metaAccount.findMany({
      where: { facebookAccountId: account.id, organizationId, userId },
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
          userId,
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

    return this.getConnectionOverview(organizationId, userId);
  }

  async listBusinesses(organizationId: string, userId: string) {
    const facebook = await this.getPrimaryFacebookAccount(organizationId, userId);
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
    byotOnly: boolean;
  } {
    return {
      mockMeta: isMockMeta(),
      oauthAvailable: false,
      systemTokenMode: false,
      byotOnly: true,
    };
  }

  async listAccounts(organizationId: string, userId: string) {
    const facebook = await this.getPrimaryFacebookAccount(organizationId, userId);
    if (facebook?.tokenStatus === FacebookTokenStatus.ACTIVE) {
      try {
        const token = this.encryption.decrypt(facebook.accessTokenEncrypted);
        await this.touchValidatedToken(facebook.id, token);
        await this.assetSync.syncAdAccountsFromApi(
          organizationId,
          userId,
          facebook.id,
          token,
          facebook.tokenExpiresAt,
          facebook.facebookUserId,
        );
      } catch (err) {
        this.logger.warn(
          { organizationId, err: (err as Error).message },
          'Live Meta ad account fetch failed; returning last synced list',
        );
      }
      return this.listAccountsFromDb(organizationId, userId);
    }

    return this.listAccountsFromDb(organizationId, userId);
  }

  private async touchValidatedToken(facebookAccountId: string, accessToken: string): Promise<void> {
    if (isMockMeta()) {
      await this.prisma.facebookAccount.update({
        where: { id: facebookAccountId },
        data: { lastSyncedAt: new Date() },
      });
      return;
    }
    try {
      await this.metaApi.validateAccessToken(accessToken);
      await this.prisma.facebookAccount.update({
        where: { id: facebookAccountId },
        data: { lastSyncedAt: new Date(), tokenStatus: FacebookTokenStatus.ACTIVE },
      });
    } catch (err) {
      await this.prisma.facebookAccount.update({
        where: { id: facebookAccountId },
        data: { tokenStatus: FacebookTokenStatus.EXPIRED },
      });
      throw err;
    }
  }

  private async listAccountsFromDb(organizationId: string, userId: string) {
    const org = await this.prisma.organization.findUnique({
      where: { id: organizationId },
      select: { selectedMetaAccountId: true },
    });

    const primaryFacebook = await this.getPrimaryFacebookAccount(organizationId, userId);

    const all = await this.prisma.metaAccount.findMany({
      where: {
        organizationId,
        userId,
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

  async getConnectionOverview(organizationId: string, userId: string) {
    const facebook = await this.getPrimaryFacebookAccount(organizationId, userId);
    const selected = await this.getSelectedMetaAccount(organizationId, userId);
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
            scopes: facebook.scopes?.split(',').filter(Boolean) ?? [],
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
      (await this.getSelectedMetaAccount(organizationId, userId))?.id;
    if (!dbId) {
      this.logger.log('[Assets] No ad account selected — pages list empty');
      return [];
    }

    const account = await this.getAccountForOrg(organizationId, userId, dbId);
    const accessToken = await this.getAccessToken(account.id, userId);
    const promotePages = await this.metaApi.listAdAccountPromotePages(
      accessToken,
      account.metaAccountId,
    );

    const facebook = await this.getPrimaryFacebookAccount(organizationId, userId);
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
      (await this.getSelectedMetaAccount(organizationId, userId))?.id;
    if (!dbId) {
      this.logger.log('[Assets] No ad account selected — Instagram list empty');
      return [];
    }

    const account = await this.getAccountForOrg(organizationId, userId, dbId);
    const accessToken = await this.getAccessToken(account.id, userId);
    const igAccounts = await this.metaApi.listAdAccountInstagramAccounts(
      accessToken,
      account.metaAccountId,
    );

    const facebook = await this.getPrimaryFacebookAccount(organizationId, userId);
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
      const facebook = await this.getPrimaryFacebookAccount(organizationId, userId);
      if (facebook) {
        await this.assetSync.clearAssetSelections(facebook.id);
      }
    }

    await this.getAccountForOrg(organizationId, userId, metaAccountDbId);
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
    const facebook = await this.getPrimaryFacebookAccount(organizationId, userId);
    if (!facebook) {
      throw new BadRequestException('No Meta access token connected. Paste a Facebook User access token first.');
    }
    if (facebook.tokenStatus !== FacebookTokenStatus.ACTIVE) {
      throw new BadRequestException('Facebook authorization expired. Please reconnect.');
    }
    const token = this.encryption.decrypt(facebook.accessTokenEncrypted);
    return this.assetSync.syncAllAssets(
      organizationId,
      userId,
      facebook.id,
      token,
      facebook.tokenExpiresAt,
      facebook.facebookUserId,
    );
  }

  async getSelectedMetaAccount(organizationId: string, userId?: string) {
    const org = await this.prisma.organization.findUnique({
      where: { id: organizationId },
      include: { selectedMetaAccount: true },
    });
    if (
      org?.selectedMetaAccount &&
      org.selectedMetaAccount.isActive &&
      (!userId || org.selectedMetaAccount.userId === userId)
    ) {
      return org.selectedMetaAccount;
    }
    return this.prisma.metaAccount.findFirst({
      where: { organizationId, ...(userId ? { userId } : {}), isActive: true },
      orderBy: { updatedAt: 'desc' },
    });
  }

  async listCampaigns(organizationId: string, userId: string, metaAccountDbId: string) {
    await this.getAccountForOrg(organizationId, userId, metaAccountDbId);
    return this.prisma.campaign.findMany({
      where: { metaAccountId: metaAccountDbId, organizationId, metaAccount: { userId } },
      select: { id: true, name: true, metaCampaignId: true, status: true, objective: true },
      orderBy: { name: 'asc' },
    });
  }

  async listAdSets(organizationId: string, userId: string, campaignDbId: string) {
    const campaign = await this.prisma.campaign.findFirst({
      where: { id: campaignDbId, organizationId, metaAccount: { userId } },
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

  async syncCampaigns(organizationId: string, userId: string, metaAccountId: string) {
    const account = await this.getAccountForOrg(organizationId, userId, metaAccountId);
    const accessToken = await this.getAccessToken(account.id, userId);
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

  async syncAdSets(organizationId: string, userId: string, campaignId: string) {
    const campaign = await this.prisma.campaign.findFirst({
      where: { id: campaignId, organizationId, metaAccount: { userId } },
      include: { metaAccount: true },
    });
    if (!campaign) {
      throw new NotFoundException('Campaign not found');
    }

    const accessToken = await this.getAccessToken(campaign.metaAccount.id, userId);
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

  async getAccessToken(metaAccountDbId: string, userId?: string): Promise<string> {
    const account = await this.prisma.metaAccount.findFirst({
      where: { id: metaAccountDbId, ...(userId ? { userId } : {}) },
      include: { facebookAccount: true },
    });
    if (!account) throw new NotFoundException('Meta account not found');

    const facebook = account.facebookAccount;

    if (facebook) {
      if (facebook.tokenStatus !== FacebookTokenStatus.ACTIVE) {
        throw new BadRequestException(
          'Meta token expired or revoked. Paste a new Facebook User access token.',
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

    throw new BadRequestException(
      'No Meta access token for this account. Paste a Facebook User access token on Meta Assets.',
    );
  }

  async getPageId(organizationId?: string, facebookAccountId?: string): Promise<string> {
    if (facebookAccountId || organizationId) {
      const page = await this.prisma.facebookPage.findFirst({
        where: {
          isSelected: true,
          ...(facebookAccountId
            ? { facebookAccountId }
            : { facebookAccount: { organizationId } }),
        },
        orderBy: { updatedAt: 'desc' },
      });
      if (page) return page.pageId;
    }

    if (isMockMeta()) return 'mock-page-id';
    throw new BadRequestException(
      'No Facebook Page selected. Connect a token and select a Page on Meta Assets.',
    );
  }

  async resolveInstagramUserId(
    accessToken: string,
    organizationId?: string,
    facebookAccountId?: string,
  ): Promise<string> {
    if (facebookAccountId || organizationId) {
      const ig = await this.prisma.instagramAccount.findFirst({
        where: {
          isSelected: true,
          ...(facebookAccountId
            ? { facebookAccountId }
            : { facebookAccount: { organizationId } }),
        },
        orderBy: { updatedAt: 'desc' },
      });
      if (ig) return ig.instagramId;
    }

    if (isMockMeta()) return 'mock-instagram-user-id';

    const pageId = await this.getPageId(organizationId, facebookAccountId);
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
    metaAccountDbId: string | undefined,
    fields: Omit<PlacementCreativeInput, 'pageId' | 'instagramUserId' | 'placementMode'> & {
      name: string;
    },
  ): Promise<PlacementCreativeInput & { name: string }> {
    const placementMode = getMetaCreativePlacementMode(this.config);
    const metaAccount = metaAccountDbId
      ? await this.prisma.metaAccount.findUnique({
          where: { id: metaAccountDbId },
          select: { facebookAccountId: true },
        })
      : null;
    const pageId = await this.getPageId(organizationId, metaAccount?.facebookAccountId ?? undefined);
    const params: PlacementCreativeInput & { name: string } = {
      ...fields,
      pageId,
      placementMode,
    };
    if (requiresInstagramForPlacements(placementMode)) {
      params.instagramUserId = await this.resolveInstagramUserId(
        accessToken,
        organizationId,
        metaAccount?.facebookAccountId ?? undefined,
      );
    }
    return params;
  }

  async getInstagramStatus(accessToken?: string, organizationId?: string, userId?: string) {
    const facebook = organizationId && userId
      ? await this.getPrimaryFacebookAccount(organizationId, userId)
      : null;
    const page = facebook
      ? await this.prisma.facebookPage.findFirst({
          where: { facebookAccountId: facebook.id, isSelected: true },
          orderBy: { updatedAt: 'desc' },
        })
      : null;
    const pageId = page?.pageId ?? null;
    if (!accessToken || !pageId || isMockMeta()) {
      return {
        pageId,
        instagramUserId: isMockMeta() ? 'mock-instagram-user-id' : null,
        source: 'mock' as const,
        ready: isMockMeta(),
      };
    }

    let ig: { id: string; username?: string } | null = null;
    try {
      ig = await this.metaApi.getInstagramBusinessAccount(accessToken, pageId);
    } catch {
      return {
        pageId,
        instagramUserId: null,
        source: 'page' as const,
        ready: false,
        message: 'Could not load Instagram from Meta with the connected user token.',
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
        'Instagram account not found for this Page. Link Instagram in Meta Business Settings and refresh assets.',
    };
  }

  async getCtaOptions(organizationId: string, userId: string, metaAccountDbId: string) {
    const account = await this.getAccountForOrg(organizationId, userId, metaAccountDbId);
    const token = await this.getAccessToken(account.id, userId);
    return this.metaApi.getAccountCtaOptions(token, account.metaAccountId);
  }

  private async getPrimaryFacebookAccount(organizationId: string, userId: string) {
    return this.prisma.facebookAccount.findFirst({
      where: { organizationId, userId, isPrimary: true },
      orderBy: { updatedAt: 'desc' },
    });
  }

  private async getAccountForOrg(organizationId: string, userId: string, id: string) {
    const account = await this.prisma.metaAccount.findFirst({
      where: { id, organizationId, userId, isActive: true },
    });
    if (!account) throw new NotFoundException('Meta account not found');
    return account;
  }
}
