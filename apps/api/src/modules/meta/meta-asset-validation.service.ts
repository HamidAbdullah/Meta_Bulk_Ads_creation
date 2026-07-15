import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { requiresInstagramForPlacements } from '@bulk-ads/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { MetaApiService } from './meta-api.service';
import { MetaService } from './meta.service';
import { MetaAppCredentialsService } from './meta-app-credentials.service';
import { isMockMeta } from '../../config/local.config';
import { getMetaCreativePlacementMode } from '../../config/meta-creative.config';
import type {
  MetaLaunchAssetChecks,
  MetaLaunchAssetRef,
  MetaLaunchAssetValidationResult,
} from './meta-asset-validation.types';

@Injectable()
export class MetaAssetValidationService {
  private readonly logger = new Logger(MetaAssetValidationService.name);

  constructor(
    private prisma: PrismaService,
    private metaApi: MetaApiService,
    private metaService: MetaService,
    private metaAppCredentials: MetaAppCredentialsService,
    private config: ConfigService,
  ) {}

  async validateForLaunch(
    organizationId: string,
    metaAccountDbId: string,
    userId?: string,
  ): Promise<MetaLaunchAssetValidationResult> {
    const placementMode = getMetaCreativePlacementMode(this.config);
    const requiresInstagram = requiresInstagramForPlacements(placementMode);

    const account = await this.prisma.metaAccount.findFirst({
      where: { id: metaAccountDbId, organizationId, isActive: true },
    });
    if (!account) {
      return this.fail(placementMode, requiresInstagram, null, null, null, this.emptyChecks(requiresInstagram), {
        code: 'AD_ACCOUNT_NOT_FOUND',
        message: 'Selected ad account was not found for your organization.',
        fix: 'Choose an ad account from Meta Assets that you have access to.',
      });
    }

    const adAccountRef: MetaLaunchAssetRef = {
      id: account.id,
      name: account.accountName ?? `Ad account ${account.metaAccountId}`,
      metaId: account.metaAccountId,
    };

    const pageRow = await this.prisma.facebookPage.findFirst({
      where: { isSelected: true, facebookAccount: { organizationId } },
      orderBy: { updatedAt: 'desc' },
    });
    const igRow = await this.prisma.instagramAccount.findFirst({
      where: { isSelected: true, facebookAccount: { organizationId } },
      orderBy: { updatedAt: 'desc' },
    });

    const envPageId = this.config.get('META_PAGE_ID')?.trim();
    const envInstagramId = this.config.get('META_INSTAGRAM_USER_ID')?.trim();

    const pageId = pageRow?.pageId ?? envPageId;
    const pageRef: MetaLaunchAssetRef | null = pageId
      ? {
          id: pageRow?.id ?? pageId,
          name: pageRow?.name ?? `Page ${pageId}`,
          metaId: pageId,
        }
      : null;

    let instagramId = requiresInstagram ? igRow?.instagramId ?? envInstagramId : undefined;
    const instagramRef: MetaLaunchAssetRef | null =
      instagramId && requiresInstagram
        ? {
            id: igRow?.id ?? instagramId,
            name: igRow?.username ? `@${igRow.username}` : `Instagram ${instagramId}`,
            metaId: instagramId,
          }
        : null;

    if (!pageId) {
      return this.fail(placementMode, requiresInstagram, adAccountRef, null, instagramRef, this.emptyChecks(requiresInstagram), {
        code: 'PAGE_NOT_SELECTED',
        message: 'No Facebook Page is selected for this organization.',
        fix: 'Open Meta Assets, select the Facebook Page connected to your ad account, then retry.',
      });
    }

    if (isMockMeta()) {
      return {
        valid: true,
        placementMode,
        requiresInstagram,
        adAccount: adAccountRef,
        page: pageRef!,
        instagram: requiresInstagram
          ? (instagramRef ?? { id: 'mock-ig', name: '@mock', metaId: 'mock-instagram-user-id' })
          : null,
        checks: {
          adAccountCanAccessPage: true,
          adAccountCanAccessInstagram: requiresInstagram ? true : null,
          pageLinkedToInstagram: requiresInstagram ? true : null,
          sameBusinessManager: requiresInstagram ? true : null,
        },
      };
    }

    let accessToken: string;
    try {
      accessToken = await this.metaService.getAccessToken(account.id);
    } catch (err) {
      return this.fail(placementMode, requiresInstagram, adAccountRef, pageRef, instagramRef, this.emptyChecks(requiresInstagram), {
        code: 'TOKEN_ERROR',
        message: (err as Error).message,
        fix: 'Reconnect Facebook on Meta Assets and ensure your token has ads_management permission.',
      });
    }

    let credentials;
    try {
      credentials = userId
        ? await this.metaAppCredentials.resolveForUser(userId)
        : this.metaAppCredentials.resolveFromEnv();
    } catch {
      credentials = this.metaAppCredentials.resolveFromEnv();
    }

    if (requiresInstagram && !instagramId) {
      const linked = await this.metaApi.getInstagramBusinessAccount(accessToken, pageId, credentials);
      if (linked?.id) {
        instagramId = linked.id;
        if (instagramRef) {
          instagramRef.metaId = linked.id;
          if (linked.username) instagramRef.name = `@${linked.username}`;
        }
      }
    }

    if (requiresInstagram && !instagramId) {
      return this.fail(placementMode, requiresInstagram, adAccountRef, pageRef, null, this.emptyChecks(requiresInstagram), {
        code: 'INSTAGRAM_NOT_SELECTED',
        message: 'No Instagram Business account is linked or selected.',
        fix:
          'In Meta Business Settings, link an Instagram Business account to your Facebook Page, then select it on Meta Assets. Or set META_CREATIVE_PLACEMENT_MODE=facebook_only to run Facebook-only ads.',
      });
    }

    const resolvedInstagramRef: MetaLaunchAssetRef | null =
      requiresInstagram && instagramId
        ? (instagramRef ?? {
            id: instagramId,
            name: `Instagram ${instagramId}`,
            metaId: instagramId,
          })
        : null;

    const [promotePages, instagramAccounts, pageLinkedIg, adAccountBusiness, pageBusiness] =
      await Promise.all([
        this.metaApi.listAdAccountPromotePages(accessToken, account.metaAccountId, credentials),
        requiresInstagram
          ? this.metaApi.listAdAccountInstagramAccounts(accessToken, account.metaAccountId, credentials)
          : Promise.resolve([]),
        requiresInstagram
          ? this.metaApi.getInstagramBusinessAccount(accessToken, pageId, credentials)
          : Promise.resolve(null),
        requiresInstagram
          ? this.metaApi.getNodeBusiness(
              accessToken,
              `act_${account.metaAccountId.replace(/^act_/, '')}`,
              credentials,
            )
          : Promise.resolve(null),
        requiresInstagram
          ? this.metaApi.getNodeBusiness(accessToken, pageId, credentials)
          : Promise.resolve(null),
      ]);

    const checks: MetaLaunchAssetChecks = {
      adAccountCanAccessPage: promotePages.some((p) => p.id === pageId),
      adAccountCanAccessInstagram: requiresInstagram
        ? instagramAccounts.some((ig) => ig.id === instagramId)
        : null,
      pageLinkedToInstagram: requiresInstagram ? pageLinkedIg?.id === instagramId : null,
      sameBusinessManager: requiresInstagram
        ? this.businessesMatch(adAccountBusiness?.id, pageBusiness?.id)
        : null,
    };

    this.logger.log(
      {
        organizationId,
        metaAccountDbId,
        metaAdAccountId: account.metaAccountId,
        placementMode,
        requiresInstagram,
        pageId,
        instagramId: instagramId ?? null,
        checks,
        promotePageCount: promotePages.length,
        instagramAccountCount: instagramAccounts.length,
      },
      'Meta launch asset pre-flight validation',
    );

    if (!checks.adAccountCanAccessPage) {
      return this.fail(placementMode, requiresInstagram, adAccountRef, pageRef, resolvedInstagramRef, checks, {
        code: 'PAGE_NOT_ON_AD_ACCOUNT',
        message: 'Selected Facebook Page is not assigned to this Ad Account.',
        fix:
          'In Meta Business Settings → Ad accounts → select your ad account → Assign assets → add this Facebook Page.',
      });
    }

    if (requiresInstagram && !checks.adAccountCanAccessInstagram) {
      return this.fail(placementMode, requiresInstagram, adAccountRef, pageRef, resolvedInstagramRef, checks, {
        code: 'INSTAGRAM_NOT_ON_AD_ACCOUNT',
        message: 'Selected Instagram account is not assigned to this Ad Account.',
        fix:
          'In Meta Business Settings → Ad accounts → select your ad account → Assign assets → add this Instagram account. Or set META_CREATIVE_PLACEMENT_MODE=facebook_only to run Facebook-only ads.',
      });
    }

    if (requiresInstagram && !checks.pageLinkedToInstagram) {
      return this.fail(placementMode, requiresInstagram, adAccountRef, pageRef, resolvedInstagramRef, checks, {
        code: 'PAGE_INSTAGRAM_MISMATCH',
        message: 'Selected Facebook Page is not linked to the selected Instagram account.',
        fix:
          'In Meta Business Settings, open your Facebook Page → Linked accounts → connect the correct Instagram Business account.',
      });
    }

    if (
      requiresInstagram &&
      checks.sameBusinessManager === false &&
      adAccountBusiness?.id &&
      pageBusiness?.id
    ) {
      return this.fail(placementMode, requiresInstagram, adAccountRef, pageRef, resolvedInstagramRef, checks, {
        code: 'BUSINESS_MANAGER_MISMATCH',
        message: 'Ad Account and Facebook Page are not in the same Meta Business Manager.',
        fix:
          'Move both assets into the same Business Manager, or assign the Page to the ad account within that Business Manager.',
      });
    }

    return {
      valid: true,
      placementMode,
      requiresInstagram,
      adAccount: adAccountRef,
      page: pageRef!,
      instagram: resolvedInstagramRef,
      checks,
    };
  }

  private businessesMatch(adAccountBusinessId?: string, pageBusinessId?: string): boolean {
    if (!adAccountBusinessId || !pageBusinessId) return true;
    return adAccountBusinessId === pageBusinessId;
  }

  private emptyChecks(requiresInstagram: boolean): MetaLaunchAssetChecks {
    return {
      adAccountCanAccessPage: false,
      adAccountCanAccessInstagram: requiresInstagram ? false : null,
      pageLinkedToInstagram: requiresInstagram ? false : null,
      sameBusinessManager: requiresInstagram ? false : null,
    };
  }

  private fail(
    placementMode: MetaLaunchAssetValidationResult['placementMode'],
    requiresInstagram: boolean,
    adAccount: MetaLaunchAssetRef | null,
    page: MetaLaunchAssetRef | null,
    instagram: MetaLaunchAssetRef | null,
    checks: MetaLaunchAssetChecks,
    error: { code: string; message: string; fix: string },
  ): MetaLaunchAssetValidationResult {
    return {
      valid: false,
      placementMode,
      requiresInstagram,
      code: error.code,
      message: error.message,
      fix: error.fix,
      adAccount,
      page,
      instagram,
      checks,
    };
  }
}
