import {
  BadRequestException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { FacebookTokenStatus } from '@prisma/client';
import { randomBytes } from 'crypto';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../../prisma/prisma.service';
import { MetaApiService } from '../meta/meta-api.service';
import {
  MetaAppCredentialsService,
  type MetaAppCredentials,
} from '../meta/meta-app-credentials.service';
import { MetaAssetSyncService } from '../meta/meta-asset-sync.service';
import { FacebookTokenValidationService } from './facebook-token-validation.service';
import { TokenEncryptionService } from '../../common/services/token-encryption.service';
import { AuditService } from '../audit/audit.service';
import { AuthTokenService } from './auth-token.service';
import { OrganizationService } from '../organization/organization.service';
import { FacebookAuthDto } from './dto/facebook-auth.dto';
import { META_FACEBOOK_POPUP_SCOPES } from '@bulk-ads/shared';
import { isMockMeta } from '../../config/local.config';
import type { FacebookOAuthDebugResponse } from './facebook-oauth-debug.types';
import {
  FacebookAuthHttpException,
  type FacebookAuthStep,
  isDevelopmentEnv,
  toFacebookAuthException,
} from './facebook-auth.errors';
import {
  buildRequestLog,
  logFacebookAuthDb,
  logFacebookAuthError,
  logFacebookAuthJwt,
  logFacebookAuthRequest,
  logFacebookAuthStep,
} from './facebook-auth.logging';

/** Must match FIREBASE_FACEBOOK_OAUTH_SCOPES in apps/web/src/lib/firebase/oauth-config.ts */
const FIREBASE_LOGIN_SCOPES = META_FACEBOOK_POPUP_SCOPES;

export interface FacebookAuthAdAccountSummary {
  id: string;
  metaAccountId: string;
  accountName: string | null;
  isSelected: boolean;
}

export interface FacebookAuthResponse {
  accessToken: string;
  refreshToken: string;
  expiresIn: string;
  user: {
    id: string;
    email: string;
    roleName: string;
    orgId: string;
    orgRole: string;
    orgName: string;
    permissions: string[];
  };
  connected: boolean;
  facebook: {
    id: string;
    name: string | null;
    email: string | null;
    pictureUrl: string | null;
  };
  /** Per-user ad accounts discovered for this Facebook login (tenant-isolated) */
  adAccounts: FacebookAuthAdAccountSummary[];
  needsAccountSelection: boolean;
  assetSync: {
    adAccountCount: number;
    pageCount: number;
    instagramCount: number;
    businessCount: number;
    warnings: string[];
  };
  userMessage?: { code: string; title: string; message: string; fix?: string };
}

@Injectable()
export class FacebookAuthService {
  private readonly logger = new Logger(FacebookAuthService.name);

  constructor(
    private prisma: PrismaService,
    private metaApi: MetaApiService,
    private assetSync: MetaAssetSyncService,
    private encryption: TokenEncryptionService,
    private jwt: JwtService,
    private audit: AuditService,
    private authTokens: AuthTokenService,
    private orgService: OrganizationService,
    private config: ConfigService,
    private metaAppCredentials: MetaAppCredentialsService,
    private tokenValidation: FacebookTokenValidationService,
  ) {}

  async getDebugInfo(): Promise<FacebookOAuthDebugResponse> {
    const metaAppId = this.config.get<string>('META_APP_ID')?.trim() ?? '';
    const metaSecret = this.config.get<string>('META_APP_SECRET')?.trim() ?? '';
    const projectId =
      this.config.get<string>('FIREBASE_PROJECT_ID')?.trim() ||
      this.config.get<string>('NEXT_PUBLIC_FIREBASE_PROJECT_ID')?.trim() ||
      'meta-bulkads';
    const frontendUrl = this.config.get<string>('FRONTEND_URL')?.trim() || 'http://localhost:3000';
    const callbackUrl = `https://${projectId}.firebaseapp.com/__/auth/handler`;
    const nodeEnv = process.env.NODE_ENV ?? 'development';

    let frontendHost = 'localhost';
    try {
      frontendHost = new URL(frontendUrl).hostname;
    } catch {
      /* keep localhost */
    }

    const authorizedDomains = [
      'localhost',
      '127.0.0.1',
      `${projectId}.firebaseapp.com`,
      frontendHost,
    ].filter((d, i, arr) => arr.indexOf(d) === i);

    const metaAppDomainsRequired = ['localhost', frontendHost].filter(
      (d, i, arr) => arr.indexOf(d) === i,
    );

    const issues: string[] = [];
    const warnings: string[] = [];
    if (!metaAppId) issues.push('META_APP_ID is missing in .env');
    if (!metaSecret) issues.push('META_APP_SECRET is missing in .env');
    if (!projectId) issues.push('FIREBASE_PROJECT_ID is missing');
    if (!this.config.get<string>('JWT_SECRET')?.trim()) {
      issues.push('JWT_SECRET is missing in .env');
    }

    const frontendUsesHttp = frontendUrl.startsWith('http://');
    if (frontendUsesHttp) {
      warnings.push(
        'FRONTEND_URL uses HTTP. If Facebook shows "isn\'t using a secure connection", set Facebook Login → Enforce HTTPS to No for dev, or use an HTTPS tunnel (ngrok).',
      );
    }

    warnings.push(
      `Firebase Console → Authentication → Facebook must use the SAME App ID as META_APP_ID (${metaAppId || 'missing'}). A mismatch causes login failures.`,
    );
    warnings.push(
      'If you see "Invalid appsecret_proof", META_APP_SECRET does not match the Meta app that issued the Facebook token (check Firebase Facebook provider App ID).',
    );
    warnings.push(
      'If the Facebook popup shows another app name (e.g. "Snapcart"), that is your Meta app display name — rename it under Meta → Settings → Basic, or use the correct App ID in .env and Firebase.',
    );

    let databaseReachable = false;
    let operatorRoleSeeded = false;
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      databaseReachable = true;
      operatorRoleSeeded = Boolean(
        await this.prisma.role.findUnique({ where: { name: 'OPERATOR' } }),
      );
      if (!operatorRoleSeeded) {
        issues.push('OPERATOR role is not seeded — run database seed');
      }
    } catch (err) {
      issues.push(`Database unreachable: ${(err as Error).message}`);
    }

    const firebaseConfigured = Boolean(metaAppId && metaSecret && projectId);

    return {
      firebaseConfigured,
      facebookProviderEnabled: firebaseConfigured,
      facebookAppIdPresent: Boolean(metaAppId),
      facebookAppId: metaAppId || null,
      firebaseProjectId: projectId,
      callbackUrl,
      requestedScopes: [...FIREBASE_LOGIN_SCOPES],
      futureMarketingScopes: this.metaApi.getOAuthScopes(),
      authorizedDomains,
      metaAppDomainsRequired,
      frontendUrl,
      oauthReady: issues.length === 0,
      issues,
      warnings,
      checklist: {
        metaAppIdInEnv: Boolean(metaAppId),
        metaAppSecretInEnv: Boolean(metaSecret),
        firebaseRedirectUriInMeta: true,
        webOAuthLoginEnabled: true,
        localhostInAppDomains: true,
        localhostInFirebaseAuthorizedDomains: true,
      },
      flow:
        'Firebase signInWithPopup → POST /api/v1/auth/facebook → Graph /me + asset sync → per-user ad account selection',
      mockMeta: isMockMeta(),
      nodeEnv,
      runtime: {
        databaseReachable,
        operatorRoleSeeded,
        jwtConfigured: Boolean(this.config.get<string>('JWT_SECRET')?.trim()),
        tokenEncryptionConfigured: Boolean(
          this.config.get<string>('TOKEN_ENCRYPTION_KEY')?.trim() ||
            this.config.get<string>('JWT_SECRET')?.trim(),
        ),
        metaAppId: metaAppId || null,
        metaAppSecretConfigured: Boolean(metaSecret),
        metaAppSecretLength: metaSecret ? metaSecret.length : null,
        appSecretProofNote:
          'Server Graph API calls include appsecret_proof when META_APP_SECRET is set. Secret must match the app that issued the user access token.',
      },
    };
  }

  /**
   * Verify Facebook token via Graph API, persist user + Meta assets, return app JWT.
   * @param linkToUserId When set (reconnect), attach Facebook to an existing logged-in user.
   */
  async authenticateWithFacebook(
    dto: FacebookAuthDto,
    linkToUserId?: string,
  ): Promise<FacebookAuthResponse> {
    const requestLog = buildRequestLog(dto, linkToUserId);
    logFacebookAuthRequest(requestLog);

    try {
      return await this.runFacebookAuth(dto, linkToUserId);
    } catch (err) {
      logFacebookAuthError('authenticateWithFacebook', err, { ...requestLog });
      if (err instanceof FacebookAuthHttpException) throw err;
      throw toFacebookAuthException(err, 'verify_facebook_token', 'Facebook authentication failed');
    }
  }

  private async runFacebookAuth(
    dto: FacebookAuthDto,
    linkToUserId?: string,
  ): Promise<FacebookAuthResponse> {
    this.validatePayload(dto);

    let appCredentials: MetaAppCredentials | undefined;
    await this.runStep('resolve_meta_credentials', async () => {
      if (linkToUserId) {
        try {
          appCredentials = await this.metaAppCredentials.resolveForUser(linkToUserId);
          logFacebookAuthStep('resolve_meta_credentials', {
            source: 'user_settings',
            appId: appCredentials.appId,
          });
          return;
        } catch {
          /* fall through to env */
        }
      }
      appCredentials = this.metaAppCredentials.resolveFromEnv();
      if (!appCredentials) {
        throw new BadRequestException(
          'META_APP_ID and META_APP_SECRET must be set in .env (must match Firebase Facebook provider).',
        );
      }
      logFacebookAuthStep('resolve_meta_credentials', {
        source: linkToUserId ? 'env_fallback' : 'env',
        appId: appCredentials.appId,
      });
    });

    const identity = await this.runStep('verify_facebook_token', async () =>
      this.tokenValidation.validateLogin(dto, appCredentials!),
    );

    let userId = linkToUserId;
    if (userId) {
      await this.runStep('resolve_user', async () => {
        const user = await this.prisma.user.findUnique({ where: { id: userId } });
        if (!user) throw new UnauthorizedException('User not found');
        logFacebookAuthDb('user.findUnique', { userId, found: true });
      });
    } else {
      userId = await this.runStep('resolve_user', async () =>
        this.findOrCreateUser(
          identity.facebookUserId,
          dto.email ?? identity.email,
          dto.name ?? identity.name,
        ),
      );
    }

    const { metaAccessToken, expiresAt } = await this.runStep(
      'exchange_long_lived_token',
      async () => this.exchangeTokenForUser(userId!, dto.accessToken),
    );

    const pictureUrl = identity.pictureUrl ?? dto.avatar ?? dto.pictureUrl ?? null;

    const membership = await this.orgService.getDefaultMembership(userId!);
    const organizationId = membership.organizationId;

    const facebookAccount = await this.runStep('persist_facebook_account', async () => {
      await this.prisma.facebookAccount.updateMany({
        where: { organizationId, userId: userId! },
        data: { isPrimary: false },
      });
      logFacebookAuthDb('facebookAccount.updateMany', { userId, organizationId, isPrimary: false });

      const account = await this.prisma.facebookAccount.upsert({
        where: {
          organizationId_facebookUserId: {
            organizationId,
            facebookUserId: identity.facebookUserId,
          },
        },
        update: {
          accessTokenEncrypted: this.encryption.encrypt(metaAccessToken),
          tokenExpiresAt: expiresAt,
          name: dto.name ?? identity.name,
          email: dto.email ?? identity.email,
          pictureUrl,
          tokenStatus: FacebookTokenStatus.ACTIVE,
          isPrimary: true,
          scopes: FIREBASE_LOGIN_SCOPES.join(','),
        },
        create: {
          organizationId,
          userId: userId!,
          facebookUserId: identity.facebookUserId,
          name: dto.name ?? identity.name,
          email: dto.email ?? identity.email,
          pictureUrl,
          accessTokenEncrypted: this.encryption.encrypt(metaAccessToken),
          tokenExpiresAt: expiresAt,
          scopes: FIREBASE_LOGIN_SCOPES.join(','),
          isPrimary: true,
        },
      });
      logFacebookAuthDb('facebookAccount.upsert', {
        userId,
        facebookAccountId: account.id,
        facebookUserId: identity.facebookUserId,
      });
      return account;
    });

    await this.runStep('audit_log', async () => {
      await this.audit.log({
        userId: userId!,
        action: linkToUserId ? 'FACEBOOK_CONNECT' : 'FACEBOOK_LOGIN',
        resource: 'facebook_account',
        metadata: { facebookUserId: identity.facebookUserId, provider: 'firebase' },
      });
      logFacebookAuthStep('audit_log', { userId, action: linkToUserId ? 'FACEBOOK_CONNECT' : 'FACEBOOK_LOGIN' });
    });

    await this.runStep('sync_user_profile', async () => {
      await this.syncUserProfileFromFacebook(userId!, {
        email: dto.email ?? identity.email,
        name: dto.name ?? identity.name,
      });
    });

    const tokens = await this.runStep('issue_jwt', async () => {
      const issued = await this.authTokens.issueTokens(userId!);
      logFacebookAuthJwt({
        userId: userId!,
        email: issued.user.email,
        roleName: issued.user.roleName,
        permissionCount: issued.user.permissions.length,
      });
      return issued;
    });

    let assetSync = {
      adAccountCount: 0,
      pageCount: 0,
      instagramCount: 0,
      businessCount: 0,
      warnings: [...identity.warnings],
    };
    let userMessage: FacebookAuthResponse['userMessage'];
    const credsWarning = identity.warnings.find(
      (w) =>
        w.includes('appsecret') ||
        w.includes('META_APP_SECRET') ||
        w.includes('App ID') ||
        w.includes('APP_CREDENTIALS'),
    );
    if (credsWarning) {
      userMessage = {
        code: 'APP_CREDENTIALS_MISMATCH',
        title: 'Meta app configuration',
        message:
          'Signed in with Facebook, but server Meta credentials need to match Firebase.',
        fix: 'Copy App ID and App Secret from Meta → Settings → Basic into .env and Firebase Authentication → Facebook, then restart pnpm dev.',
      };
    }

    const profileHint = {
      name: identity.name,
      email: identity.email,
      pictureUrl: pictureUrl ?? undefined,
    };

    await this.runStep('sync_meta_assets', async () => {
      try {
        const syncResult = await this.assetSync.syncAllAssets(
          organizationId,
          userId!,
          facebookAccount.id,
          metaAccessToken,
          expiresAt,
          identity.facebookUserId,
          profileHint,
          { adAccountsOnly: true },
        );
        assetSync = {
          adAccountCount: syncResult.adAccountCount,
          pageCount: syncResult.pageCount,
          instagramCount: syncResult.instagramCount,
          businessCount: syncResult.businessCount,
          warnings: [...assetSync.warnings, ...syncResult.warnings],
        };
        userMessage = syncResult.userMessage;
        logFacebookAuthStep('sync_meta_assets', { userId, ...assetSync });

        // Pages / Instagram / Business Managers can take 30s+ — do not block login response.
        void this.assetSync
          .syncAllAssets(
            organizationId,
            userId!,
            facebookAccount.id,
            metaAccessToken,
            expiresAt,
            identity.facebookUserId,
            profileHint,
            { supplementaryOnly: true },
          )
          .then((bg) => {
            logFacebookAuthStep('sync_meta_assets_background', {
              userId,
              pageCount: bg.pageCount,
              instagramCount: bg.instagramCount,
              businessCount: bg.businessCount,
            });
          })
          .catch((err) => {
            this.logger.warn(
              { err: (err as Error).message, stack: (err as Error).stack, userId },
              'Background Meta asset sync failed after Facebook login',
            );
          });
      } catch (err) {
        const msg = (err as Error).message;
        assetSync.warnings.push(msg);
        this.logger.warn({ err: msg, stack: (err as Error).stack, userId }, 'Meta asset sync failed after Facebook login');
      }
    });

    const adAccounts = await this.listUserAdAccountSummaries(organizationId);

    // In mock mode, ensure the user's org always has a demo ad account so they land on /dashboard
    if (isMockMeta() && adAccounts.length === 0) {
      try {
        await this.prisma.metaAccount.upsert({
          where: { organizationId_metaAccountId: { organizationId, metaAccountId: 'demo-account' } },
          update: { isActive: true, facebookAccountId: facebookAccount.id, userId: userId! },
          create: {
            organizationId,
            userId: userId!,
            facebookAccountId: facebookAccount.id,
            metaUserId: identity.facebookUserId,
            metaAccountId: 'demo-account',
            accountName: 'Demo Ad Account (Local)',
            accessToken: this.encryption.encrypt(metaAccessToken),
            tokenExpiresAt: expiresAt,
            isActive: true,
          },
        });
        const demoAccount = await this.prisma.metaAccount.findFirst({
          where: { organizationId, metaAccountId: 'demo-account', isActive: true },
        });
        if (demoAccount) {
          await this.prisma.organization.update({
            where: { id: organizationId },
            data: { selectedMetaAccountId: demoAccount.id },
          });
        }
        logFacebookAuthStep('sync_meta_assets', { userId, mockFallback: true });
      } catch (fallbackErr) {
        this.logger.warn({ err: (fallbackErr as Error).message }, 'Mock meta account provisioning failed');
      }
    }

    // Auto-select the first account if none is selected yet
    const finalAdAccounts = await this.listUserAdAccountSummaries(organizationId);
    if (finalAdAccounts.length > 0 && !finalAdAccounts.some((a) => a.isSelected)) {
      try {
        await this.prisma.organization.update({
          where: { id: organizationId },
          data: { selectedMetaAccountId: finalAdAccounts[0].id },
        });
        finalAdAccounts[0].isSelected = true;
      } catch {
        /* non-critical */
      }
    }

    return {
      ...tokens,
      connected: true,
      facebook: {
        id: identity.facebookUserId,
        name: dto.name ?? identity.name ?? null,
        email: dto.email ?? identity.email ?? null,
        pictureUrl,
      },
      adAccounts: finalAdAccounts,
      needsAccountSelection:
        finalAdAccounts.length === 0 ||
        (finalAdAccounts.length > 1 && !finalAdAccounts.some((a) => a.isSelected)),
      assetSync,
      userMessage,
    };
  }

  private async listUserAdAccountSummaries(
    organizationId: string,
  ): Promise<FacebookAuthAdAccountSummary[]> {
    const org = await this.prisma.organization.findUnique({
      where: { id: organizationId },
      select: { selectedMetaAccountId: true },
    });
    const rows = await this.prisma.metaAccount.findMany({
      where: { organizationId, isActive: true },
      select: {
        id: true,
        metaAccountId: true,
        accountName: true,
      },
      orderBy: { accountName: 'asc' },
    });
    return rows.map((r) => ({
      id: r.id,
      metaAccountId: r.metaAccountId,
      accountName: r.accountName,
      isSelected: r.id === org?.selectedMetaAccountId,
    }));
  }

  private validatePayload(dto: FacebookAuthDto): void {
    const step: FacebookAuthStep = 'validate_payload';
    if (!dto.accessToken?.trim()) {
      throw new FacebookAuthHttpException({
        error: 'FACEBOOK_AUTH_FAILED',
        message: 'accessToken is required',
        step,
        statusCode: 400,
      });
    }
    if (!dto.facebookUserId?.trim()) {
      throw new FacebookAuthHttpException({
        error: 'FACEBOOK_AUTH_FAILED',
        message: 'facebookUserId is required',
        step,
        statusCode: 400,
      });
    }
    if (!/^\d{5,20}$/.test(dto.facebookUserId)) {
      throw new FacebookAuthHttpException({
        error: 'FACEBOOK_AUTH_FAILED',
        message: 'facebookUserId must be a numeric Facebook user ID',
        step,
        statusCode: 400,
      });
    }
    if (dto.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(dto.email)) {
      throw new FacebookAuthHttpException({
        error: 'FACEBOOK_AUTH_FAILED',
        message: 'email must be a valid email address',
        step,
        statusCode: 400,
      });
    }
    if (!dto.firebaseIdToken?.trim() || !dto.firebaseUid?.trim()) {
      throw new FacebookAuthHttpException({
        error: 'FACEBOOK_AUTH_FAILED',
        message: 'firebaseIdToken and firebaseUid are required',
        step,
        statusCode: 400,
      });
    }
    logFacebookAuthStep('validate_payload', { ok: true });
  }

  private async runStep<T>(step: FacebookAuthStep, fn: () => Promise<T>): Promise<T> {
    try {
      return await fn();
    } catch (err) {
      logFacebookAuthError(step, err);
      if (err instanceof FacebookAuthHttpException) throw err;
      throw toFacebookAuthException(err, step, `Failed at step: ${step}`);
    }
  }

  private async exchangeTokenForUser(userId: string, accessToken: string) {
    if (isMockMeta()) {
      return {
        metaAccessToken: accessToken,
        expiresAt: new Date(Date.now() + 60 * 24 * 60 * 60 * 1000),
      };
    }

    let metaAccessToken = accessToken;
    let expiresAt = new Date(Date.now() + 60 * 60 * 1000);

    try {
      const appCredentials = await this.metaAppCredentials.resolveForUser(userId);
      const long = await this.metaApi.getLongLivedToken(accessToken, appCredentials);
      metaAccessToken = long.accessToken;
      expiresAt = long.expiresIn
        ? new Date(Date.now() + long.expiresIn * 1000)
        : new Date(Date.now() + 60 * 24 * 60 * 60 * 1000);
      logFacebookAuthStep('exchange_long_lived_token', { userId, exchanged: true });
    } catch (err) {
      this.logger.warn(
        { err: (err as Error).message, userId, stack: (err as Error).stack },
        'Could not exchange for long-lived token; using short-lived token',
      );
    }

    return { metaAccessToken, expiresAt };
  }

  private async findOrCreateUser(
    facebookUserId: string,
    email?: string,
    name?: string,
  ): Promise<string> {
    const existing = await this.prisma.facebookAccount.findFirst({
      where: { facebookUserId },
      select: { userId: true },
    });
    if (existing) {
      logFacebookAuthDb('facebookAccount.findFirst', {
        facebookUserId,
        userId: existing.userId,
        action: 'reuse_existing',
      });
      return existing.userId;
    }

    const operatorRole = await this.prisma.role.findUnique({ where: { name: 'OPERATOR' } });
    if (!operatorRole) {
      throw new BadRequestException(
        'Default OPERATOR role is not seeded. Run: pnpm --filter api prisma db seed',
      );
    }

    const safeEmail =
      email && !email.endsWith('@facebook.com')
        ? email.trim().toLowerCase()
        : `fb_${facebookUserId}@facebook.bulkads.local`;

    const [firstName, ...rest] = (name ?? 'Facebook User').split(' ');
    const passwordHash = await bcrypt.hash(randomBytes(32).toString('hex'), 12);

    const user = await this.prisma.user.upsert({
      where: { email: safeEmail },
      update: {
        firstName: firstName || 'Facebook',
        lastName: rest.join(' ') || 'User',
      },
      create: {
        email: safeEmail,
        passwordHash,
        firstName: firstName || 'Facebook',
        lastName: rest.join(' ') || 'User',
        roleId: operatorRole.id,
      },
    });

    logFacebookAuthDb('user.upsert', {
      userId: user.id,
      email: safeEmail,
      createdOrUpdated: true,
    });

    return user.id;
  }

  private async syncUserProfileFromFacebook(
    userId: string,
    profile: { email?: string | null; name?: string | null },
  ): Promise<void> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) return;

    const fbEmail = profile.email?.trim().toLowerCase();
    const isRealFacebookEmail = Boolean(
      fbEmail && !fbEmail.endsWith('@facebook.com') && fbEmail.includes('@'),
    );
    const isDevPlaceholder =
      user.email.endsWith('@bulkads.local') || user.email.startsWith('fb_');

    const updates: { email?: string; firstName?: string; lastName?: string } = {};

    if (profile.name?.trim()) {
      const [firstName, ...rest] = profile.name.trim().split(/\s+/);
      updates.firstName = firstName || user.firstName || undefined;
      updates.lastName = rest.join(' ') || user.lastName || undefined;
    }

    if (isRealFacebookEmail && isDevPlaceholder) {
      const conflict = await this.prisma.user.findUnique({ where: { email: fbEmail! } });
      if (!conflict || conflict.id === userId) {
        updates.email = fbEmail!;
      }
    }

    if (Object.keys(updates).length === 0) return;

    await this.prisma.user.update({ where: { id: userId }, data: updates });
    logFacebookAuthDb('user.update', { userId, ...updates });
  }

  resolveUserIdFromAuthorization(authorization?: string): string | undefined {
    if (!authorization?.startsWith('Bearer ')) return undefined;
    const token = authorization.slice(7);
    try {
      const payload = this.jwt.verify<{ sub: string }>(token);
      return payload.sub;
    } catch {
      return undefined;
    }
  }
}
