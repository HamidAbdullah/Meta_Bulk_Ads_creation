import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import {
  META_AUTH_ERROR_CODES,
  META_AUTH_MESSAGES,
  META_FACEBOOK_POPUP_SCOPES,
  META_LOGIN_OPTIONAL_SCOPES,
  META_LOGIN_REQUIRED_SCOPES,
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

export interface SyncAllAssetsOptions {
  /** Profile + ad accounts only — keeps login responses fast. */
  adAccountsOnly?: boolean;
  /** Pages, Instagram, and Business Managers (run after login in background). */
  supplementaryOnly?: boolean;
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
    options?: SyncAllAssetsOptions,
  ): Promise<MetaAssetSyncResult> {
    const adAccountsOnly = options?.adAccountsOnly === true;
    const supplementaryOnly = options?.supplementaryOnly === true;
    const encrypted = this.encryption.encrypt(accessToken);
    const credentials = await this.metaAppCredentials.resolveForUser(userId);
    const warnings: string[] = [];

    this.logger.log(
      {
        organizationId,
        userId,
        facebookUserId,
        facebookAccountId,
        adAccountsOnly,
        supplementaryOnly,
      },
      '[SyncAllAssets] Starting Meta asset sync',
    );

    let adAccounts: Awaited<ReturnType<MetaApiService['getAdAccounts']>> = [];

    if (!supplementaryOnly) {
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

      // Fetch ad accounts independently — never let pages/business errors block this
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
      } catch (err) {
        const raw = (err as Error).message;
        warnings.push(`Ad accounts sync failed: ${raw}`);
        this.logger.warn({ organizationId, facebookUserId, err: raw }, '[SyncAllAssets] Ad account sync failed');
        const friendly = metaAuthMessageFromGraph(raw);
        if (friendly) warnings.push(friendly.fix ? `${friendly.message} ${friendly.fix}` : friendly.message);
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

      if (adAccountsOnly) {
        return this.buildSyncResult({
          organizationId,
          facebookUserId,
          adAccounts,
          pages: [],
          businesses: [],
          instagramCount: 0,
          warnings,
        });
      }
    }

    let pages: Awaited<ReturnType<MetaApiService['getFacebookPages']>> = [];
    let businesses: Awaited<ReturnType<MetaApiService['getBusinesses']>> = [];

    // Fetch pages independently — requires pages_show_list scope
    try {
      pages = await this.metaApi.getFacebookPages(accessToken, credentials);
    } catch (err) {
      const raw = (err as Error).message;
      warnings.push(`Pages sync skipped: ${raw}`);
      this.logger.warn({ organizationId, facebookUserId, err: raw }, '[SyncAllAssets] Pages fetch failed — pages_show_list may not be granted');
    }

    // Fetch businesses independently — requires business_management scope
    try {
      businesses = await this.metaApi.getBusinesses(accessToken, credentials);
    } catch (err) {
      const raw = (err as Error).message;
      warnings.push(`Business Managers sync skipped: ${raw}`);
      this.logger.warn({ organizationId, facebookUserId, err: raw }, '[SyncAllAssets] Businesses fetch failed — business_management may not be granted');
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

    return this.buildSyncResult({
      organizationId,
      facebookUserId,
      adAccounts,
      pages,
      businesses,
      instagramCount,
      warnings,
      warnIfNoAdAccounts: !options?.supplementaryOnly,
    });
  }

  private buildSyncResult(params: {
    organizationId: string;
    facebookUserId: string;
    adAccounts: Awaited<ReturnType<MetaApiService['getAdAccounts']>>;
    pages: Awaited<ReturnType<MetaApiService['getFacebookPages']>>;
    businesses: Awaited<ReturnType<MetaApiService['getBusinesses']>>;
    instagramCount: number;
    warnings: string[];
    warnIfNoAdAccounts?: boolean;
  }): MetaAssetSyncResult {
    const {
      organizationId,
      facebookUserId,
      adAccounts,
      pages,
      businesses,
      instagramCount,
      warnings,
      warnIfNoAdAccounts = true,
    } = params;

    const result: MetaAssetSyncResult = {
      adAccountCount: adAccounts.length,
      pageCount: pages.length,
      instagramCount,
      businessCount: businesses.length,
      warnings,
    };

    this.logger.log(
      {
        organizationId,
        facebookUserId,
        adAccountCount: adAccounts.length,
        pageCount: pages.length,
        instagramCount,
        businessCount: businesses.length,
        warningCount: warnings.length,
        warnings,
      },
      '[SyncAllAssets] Sync complete',
    );

    if (warnIfNoAdAccounts && adAccounts.length === 0) {
      const credsHint = warnings.some(
        (w) => w.includes('appsecret_proof') || w.includes('META_APP_SECRET'),
      );
      const permissionHint = warnings.some(
        (w) =>
          w.includes('(#100)') ||
          w.includes('Missing Permission') ||
          w.includes('(#200)') ||
          w.includes('ads_management') ||
          w.includes('permission'),
      );
      result.userMessage = credsHint
        ? META_AUTH_MESSAGES[META_AUTH_ERROR_CODES.APP_CREDENTIALS_MISMATCH]
        : permissionHint
          ? META_AUTH_MESSAGES[META_AUTH_ERROR_CODES.PERMISSION_MISSING]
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

  /** Clears org-wide page/Instagram selection when the active ad account changes. */
  async clearAssetSelections(facebookAccountId: string) {
    await this.prisma.facebookPage.updateMany({
      where: { facebookAccountId },
      data: { isSelected: false },
    });
    await this.prisma.instagramAccount.updateMany({
      where: { facebookAccountId },
      data: { isSelected: false },
    });
    this.logger.log({ facebookAccountId }, '[Assets] Cleared page and Instagram selections');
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

  async selectInstagram(organizationId: string, instagramDbId: string) {
    const ig = await this.prisma.instagramAccount.findFirst({
      where: { id: instagramDbId, facebookAccount: { organizationId } },
    });
    if (!ig) throw new Error('Instagram account not found');

    await this.prisma.instagramAccount.updateMany({
      where: { facebookAccountId: ig.facebookAccountId },
      data: { isSelected: false },
    });
    await this.prisma.instagramAccount.update({
      where: { id: instagramDbId },
      data: { isSelected: true },
    });
    this.logger.log(
      { organizationId, instagramDbId, instagramId: ig.instagramId, username: ig.username },
      '[Assets] Instagram account selected',
    );
    return ig;
  }

  /**
   * Fetch ad accounts live from Meta Graph API, upsert DB ids for FK references,
   * and deactivate any accounts Meta no longer returns (revoked/disabled access).
   *
   * account_status values (Meta):
   *   1  = ACTIVE
   *   2  = DISABLED (by advertiser)
   *   3  = UNSETTLED
   *   7  = PENDING_RISK_REVIEW
   *   9  = IN_GRACE_PERIOD
   *   100 = PENDING_CLOSURE
   *   101 = CLOSED
   *   201 = ANY_ACTIVE
   *   202 = ANY_CLOSED
   *
   * We accept all statuses except 101 (CLOSED) and 100 (PENDING_CLOSURE) so that
   * disabled/suspended/grace-period accounts still appear for users to see.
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

    const REQUIRED_SCOPES_FOR_ADS: string[] = [...META_FACEBOOK_POPUP_SCOPES];

    // ── Permission audit: GET /me/permissions (authoritative) ─────────────────
    // This is the FIRST thing to check — it tells us exactly what the user granted.
    // If ads_management is missing, Marketing API calls will fail with (#100).
    try {
      const perms = await this.metaApi.getGrantedPermissions(accessToken, creds);
      const granted = perms.filter((p) => p.status === 'granted').map((p) => p.permission);
      const declined = perms.filter((p) => p.status === 'declined').map((p) => p.permission);
      const missing = REQUIRED_SCOPES_FOR_ADS.filter((s) => !granted.includes(s));

      this.logger.log(
        {
          facebookUserId,
          organizationId,
          endpoint: 'GET /me/permissions',
          grantedPermissions: granted,
          declinedPermissions: declined,
          requiredScopes: REQUIRED_SCOPES_FOR_ADS,
          missingScopes: missing,
          hasAdsManagement: granted.includes('ads_management'),
          hasAdsRead: granted.includes('ads_read'),
          hasBusinessManagement: granted.includes('business_management'),
          hasPagesShowList: granted.includes('pages_show_list'),
          hasPagesReadEngagement: granted.includes('pages_read_engagement'),
          hasInstagramBasic: granted.includes('instagram_basic'),
          verdict: missing.length === 0 ? 'ALL_REQUIRED_SCOPES_GRANTED' : `MISSING_SCOPES: [${missing.join(', ')}]`,
        },
        '[AdAccountSync] ── PERMISSION AUDIT (GET /me/permissions) ──',
      );

      if (missing.length > 0) {
        this.logger.warn(
          {
            facebookUserId,
            organizationId,
            missingScopes: missing,
            rootCause:
              missing.includes('ads_management')
                ? '(#100) Missing Permission errors on Marketing API calls are caused by missing ads_management scope.'
                : `Missing scope(s): ${missing.join(', ')}`,
            fix: 'User must disconnect and reconnect Facebook, granting all requested permissions. If Meta app is in development mode, the Facebook user must be added as a Tester or Developer in Meta App Dashboard → Roles.',
          },
          `[AdAccountSync] ⚠️ MISSING REQUIRED PERMISSIONS: ${missing.join(', ')}`,
        );
      }

      const missingOptional = META_LOGIN_OPTIONAL_SCOPES.filter((s) => !granted.includes(s));
      if (missingOptional.length > 0) {
        this.logger.warn(
          {
            facebookUserId,
            organizationId,
            missingOptionalScopes: missingOptional,
            fix: 'Instagram-linked ads may be limited. Optional instagram_basic was not granted at login.',
          },
          `[AdAccountSync] Optional scopes not granted: ${missingOptional.join(', ')}`,
        );
      }
    } catch (err) {
      this.logger.warn(
        { facebookUserId, err: (err as Error).message },
        '[AdAccountSync] Could not fetch /me/permissions — continuing',
      );
    }

    // ── Token inspection via debug_token ──────────────────────────────────────
    try {
      const inspection = await this.metaApi.inspectAccessToken(accessToken, creds);
      this.logger.log(
        {
          facebookUserId,
          organizationId,
          tokenIsValid: inspection.isValid,
          tokenAppId: inspection.appId,
          tokenExpiry: inspection.expiresAt
            ? new Date(inspection.expiresAt * 1000).toISOString()
            : null,
          scopesFromDebugToken: inspection.scopes ?? [],
          missingScopesFromDebugToken: REQUIRED_SCOPES_FOR_ADS.filter(
            (s) => !(inspection.scopes ?? []).includes(s),
          ),
          note: 'debug_token scopes may be a subset of actual granted scopes — /me/permissions is more authoritative',
        },
        '[AdAccountSync] debug_token inspection',
      );
    } catch (err) {
      this.logger.warn(
        { err: (err as Error).message },
        '[AdAccountSync] Could not inspect token via debug_token — continuing',
      );
    }

    this.logger.log(
      {
        organizationId,
        facebookUserId,
        facebookAccountId,
        rawCount: remote.length,
        rawAccounts: remote.map((a) => ({
          id: a.id,
          name: a.name,
          account_status: a.account_status,
        })),
      },
      '[AdAccountSync] Raw ad accounts from Graph API before filtering',
    );

    // Only exclude permanently closed / pending-closure accounts.
    // Status 1=ACTIVE, 2=DISABLED, 3=UNSETTLED, 7=PENDING_RISK_REVIEW, 9=IN_GRACE_PERIOD
    // are all kept so users can see all their accessible accounts.
    const EXCLUDED_STATUSES = new Set([100, 101]); // PENDING_CLOSURE, CLOSED
    const adAccounts = remote.filter((ad) => !EXCLUDED_STATUSES.has(ad.account_status as number));

    const filtered = remote.filter((ad) => EXCLUDED_STATUSES.has(ad.account_status as number));
    if (filtered.length > 0) {
      this.logger.log(
        {
          filteredOut: filtered.map((a) => ({
            id: a.id,
            name: a.name,
            account_status: a.account_status,
          })),
        },
        '[AdAccountSync] Ad accounts excluded (CLOSED/PENDING_CLOSURE status)',
      );
    }

    this.logger.log(
      {
        organizationId,
        facebookUserId,
        totalFromApi: remote.length,
        afterFilter: adAccounts.length,
        excludedCount: filtered.length,
        keptAccounts: adAccounts.map((a) => ({
          id: a.id,
          name: a.name,
          account_status: a.account_status,
        })),
      },
      '[AdAccountSync] Ad accounts after status filter — persisting to DB',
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
          currency: (ad as { currency?: string }).currency ?? undefined,
          timezone: (ad as { timezone_name?: string }).timezone_name ?? undefined,
          syncedAt: new Date(),
        },
        create: {
          facebookAccountId,
          metaAdAccountId,
          name: ad.name,
          accountStatus: ad.account_status ?? null,
          currency: (ad as { currency?: string }).currency ?? null,
          timezone: (ad as { timezone_name?: string }).timezone_name ?? null,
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

      this.logger.log(
        { metaAdAccountId, accountName: ad.name, account_status: ad.account_status, organizationId },
        '[AdAccountSync] Upserted ad account to DB',
      );
    }

    const syncedMetaAccountIds = adAccounts.map((ad) => ad.id.replace(/^act_/, ''));

    // Only deactivate accounts that Meta no longer returns if we got at least one account back.
    // If Meta returned zero accounts (e.g. temporary API error), preserve existing records.
    if (syncedMetaAccountIds.length > 0) {
      const deactivated = await this.prisma.metaAccount.updateMany({
        where: {
          organizationId,
          facebookAccountId,
          isActive: true,
          metaAccountId: { notIn: syncedMetaAccountIds },
        },
        data: { isActive: false },
      });
      if (deactivated.count > 0) {
        this.logger.log(
          { organizationId, deactivatedCount: deactivated.count, syncedMetaAccountIds },
          '[AdAccountSync] Deactivated ad accounts no longer returned by Meta',
        );
      }
    } else {
      this.logger.warn(
        { organizationId, facebookUserId },
        '[AdAccountSync] Zero ad accounts returned from Meta — preserving existing DB records (not deactivating)',
      );
    }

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

    // Log final DB state
    const finalDbAccounts = await this.prisma.metaAccount.findMany({
      where: { organizationId, isActive: true },
      select: { id: true, metaAccountId: true, accountName: true },
    });
    this.logger.log(
      {
        organizationId,
        facebookUserId,
        dbActiveAccountCount: finalDbAccounts.length,
        dbAccounts: finalDbAccounts,
      },
      '[AdAccountSync] Final active ad accounts in DB after sync',
    );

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
