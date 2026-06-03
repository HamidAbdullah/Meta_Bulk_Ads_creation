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
import { FirebaseIdTokenService } from './firebase-id-token.service';
import { TokenEncryptionService } from '../../common/services/token-encryption.service';
import { AuditService } from '../audit/audit.service';
import { FacebookAuthDto } from './dto/facebook-auth.dto';
import { isMockMeta } from '../../config/local.config';
import type { FacebookOAuthDebugResponse } from './facebook-oauth-debug.types';
import {
  FacebookAuthHttpException,
  type FacebookAuthStep,
  isDevelopmentEnv,
  metaGraphAuthHint,
  parseMetaGraphError,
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

/** OAuth scopes for Firebase Facebook popup (Facebook Login for Business) */
const FIREBASE_LOGIN_SCOPES = ['pages_show_list', 'business_management', 'ads_read'] as const;

export interface FacebookAuthResponse {
  accessToken: string;
  refreshToken: string;
  expiresIn: string;
  user: {
    id: string;
    email: string;
    roleName: string;
    permissions: string[];
  };
  connected: boolean;
  facebook: {
    id: string;
    name: string | null;
    email: string | null;
    pictureUrl: string | null;
  };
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
    private config: ConfigService,
    private metaAppCredentials: MetaAppCredentialsService,
    private firebaseIdToken: FirebaseIdTokenService,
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
      flow: 'Firebase signInWithPopup → POST /api/v1/auth/facebook (firebaseIdToken + Facebook accessToken)',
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

    const profile = await this.runStep('verify_facebook_token', async () =>
      this.verifyViaFirebase(dto),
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
        this.findOrCreateUser(profile.id, dto.email ?? profile.email, dto.name ?? profile.name),
      );
    }

    const { metaAccessToken, expiresAt } = await this.runStep(
      'exchange_long_lived_token',
      async () => this.exchangeTokenForUser(userId!, dto.accessToken),
    );

    const pictureUrl = dto.pictureUrl ?? profile.picture?.data?.url ?? null;

    const facebookAccount = await this.runStep('persist_facebook_account', async () => {
      await this.prisma.facebookAccount.updateMany({
        where: { userId: userId! },
        data: { isPrimary: false },
      });
      logFacebookAuthDb('facebookAccount.updateMany', { userId, isPrimary: false });

      const account = await this.prisma.facebookAccount.upsert({
        where: { userId_facebookUserId: { userId: userId!, facebookUserId: profile.id } },
        update: {
          accessTokenEncrypted: this.encryption.encrypt(metaAccessToken),
          tokenExpiresAt: expiresAt,
          name: dto.name ?? profile.name,
          email: dto.email ?? profile.email,
          pictureUrl,
          tokenStatus: FacebookTokenStatus.ACTIVE,
          isPrimary: true,
        },
        create: {
          userId: userId!,
          facebookUserId: profile.id,
          name: dto.name ?? profile.name,
          email: dto.email ?? profile.email,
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
        facebookUserId: profile.id,
      });
      return account;
    });

    await this.runStep('audit_log', async () => {
      await this.audit.log({
        userId: userId!,
        action: linkToUserId ? 'FACEBOOK_CONNECT' : 'FACEBOOK_LOGIN',
        resource: 'facebook_account',
        metadata: { facebookUserId: profile.id, provider: 'firebase' },
      });
      logFacebookAuthStep('audit_log', { userId, action: linkToUserId ? 'FACEBOOK_CONNECT' : 'FACEBOOK_LOGIN' });
    });

    const tokens = await this.runStep('issue_jwt', async () => {
      const issued = await this.issueTokens(userId!);
      logFacebookAuthJwt({
        userId: userId!,
        email: issued.user.email,
        roleName: issued.user.roleName,
        permissionCount: issued.user.permissions.length,
      });
      return issued;
    });

    await this.runStep('sync_meta_assets', async () => {
      try {
        await this.assetSync.syncAllAssets(
          userId!,
          facebookAccount.id,
          metaAccessToken,
          expiresAt,
          profile.id,
        );
        logFacebookAuthStep('sync_meta_assets', { userId, success: true });
      } catch (err) {
        this.logger.warn(
          { err: (err as Error).message, userId, stack: (err as Error).stack },
          'Meta asset sync failed after Facebook login (non-fatal)',
        );
      }
    });

    return {
      ...tokens,
      connected: true,
      facebook: {
        id: profile.id,
        name: dto.name ?? profile.name ?? null,
        email: dto.email ?? profile.email ?? null,
        pictureUrl,
      },
    };
  }

  /** Login verification via Firebase (does not require Meta app secret). */
  private async verifyViaFirebase(dto: FacebookAuthDto): Promise<{
    id: string;
    name?: string;
    email?: string;
    picture?: { data?: { url?: string } };
  }> {
    logFacebookAuthStep('verify_facebook_token', {
      method: 'firebase_id_token',
      facebookUserId: dto.facebookUserId,
      firebaseUid: dto.firebaseUid,
    });

    const verified = await this.firebaseIdToken.verifyFacebookLogin({
      firebaseIdToken: dto.firebaseIdToken,
      firebaseUid: dto.firebaseUid,
      facebookUserId: dto.facebookUserId,
    });

    return {
      id: verified.facebookUserId,
      name: dto.name ?? undefined,
      email: dto.email ?? verified.email,
      picture: dto.pictureUrl ? { data: { url: dto.pictureUrl } } : undefined,
    };
  }

  /** Optional Meta Graph verification (requires matching META_APP_SECRET). */
  private async verifyFacebookAccessTokenViaMeta(
    dto: FacebookAuthDto,
    credentials: MetaAppCredentials,
  ): Promise<{
    id: string;
    name?: string;
    email?: string;
    picture?: { data?: { url?: string } };
  }> {
    logFacebookAuthStep('verify_facebook_token', {
      facebookUserId: dto.facebookUserId,
      configuredMetaAppId: credentials.appId,
      method: 'debug_token',
    });

    let inspected: Awaited<ReturnType<MetaApiService['inspectAccessToken']>>;
    try {
      inspected = await this.metaApi.inspectAccessToken(dto.accessToken, credentials);
    } catch (err) {
      const raw = err instanceof Error ? err.message : String(err);
      const graph = parseMetaGraphError(raw);
      const hint = metaGraphAuthHint(graph.graphMessage ?? raw);
      throw new FacebookAuthHttpException({
        error: 'FACEBOOK_AUTH_FAILED',
        message:
          graph.graphMessage ??
          'Meta rejected your App ID / App Secret while validating the Facebook token.',
        step: 'verify_facebook_token',
        statusCode: 502,
        meta: graph.graphCode
          ? {
              graphCode: graph.graphCode,
              graphType: graph.graphType,
              fbtraceId: graph.fbtraceId,
            }
          : undefined,
        ...(isDevelopmentEnv() && {
          development: {
            hint,
            cause: 'debug_token',
            configuredAppId: credentials.appId,
          },
        }),
      });
    }

    logFacebookAuthStep('verify_facebook_token', {
      tokenValid: inspected.isValid,
      tokenAppId: inspected.appId ?? null,
      tokenUserId: inspected.userId ?? null,
      configuredAppId: credentials.appId,
    });

    if (!inspected.isValid) {
      throw new UnauthorizedException('Facebook access token is invalid or expired');
    }

    if (inspected.appId && inspected.appId !== credentials.appId) {
      throw new FacebookAuthHttpException({
        error: 'FACEBOOK_AUTH_FAILED',
        message: `This Facebook token was issued by Meta app ${inspected.appId}, but the server is configured for app ${credentials.appId}. Use the same App ID in Firebase Authentication → Facebook and META_APP_ID in .env.`,
        step: 'verify_facebook_token',
        statusCode: 502,
        ...(isDevelopmentEnv() && {
          development: {
            hint: 'Firebase Facebook provider App ID must equal META_APP_ID.',
            tokenAppId: inspected.appId,
            configuredAppId: credentials.appId,
          },
        }),
      });
    }

    const graphUserId = inspected.userId ?? dto.facebookUserId;
    if (graphUserId !== dto.facebookUserId) {
      throw new UnauthorizedException('Facebook user ID does not match access token');
    }

    const baseProfile = {
      id: graphUserId,
      name: dto.name ?? undefined,
      email: dto.email ?? undefined,
      picture: dto.pictureUrl ? { data: { url: dto.pictureUrl } } : undefined,
    };

    try {
      const enriched = await this.metaApi.getUserProfile(dto.accessToken, credentials);
      logFacebookAuthStep('verify_facebook_token', {
        graphEnriched: true,
        graphEmailPresent: Boolean(enriched.email),
      });
      return enriched;
    } catch (err) {
      const raw = err instanceof Error ? err.message : String(err);
      const graph = parseMetaGraphError(raw);
      if (graph.graphMessage?.includes('appsecret_proof')) {
        this.logger.warn(
          {
            configuredAppId: credentials.appId,
            hint: metaGraphAuthHint(graph.graphMessage),
          },
          'getUserProfile skipped after successful debug_token — fix META_APP_SECRET for full Graph API access',
        );
        return baseProfile;
      }
      throw err;
    }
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

  private async issueTokens(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: {
        role: { include: { permissions: { include: { permission: true } } } },
      },
    });
    if (!user) {
      throw new UnauthorizedException('User not found for JWT issuance');
    }
    if (user.status !== 'ACTIVE') {
      throw new UnauthorizedException('Account is not active');
    }

    const permissions = user.role.permissions.map((rp) => rp.permission.code);
    const payload = {
      sub: user.id,
      email: user.email,
      roleId: user.roleId,
      roleName: user.role.name,
      permissions,
    };

    let accessToken: string;
    try {
      accessToken = this.jwt.sign(payload);
    } catch (err) {
      logFacebookAuthError('issue_jwt', err, { userId });
      throw new BadRequestException(
        isDevelopmentEnv()
          ? `JWT sign failed: ${(err as Error).message}. Check JWT_SECRET.`
          : 'JWT configuration error',
      );
    }

    const refreshToken = randomBytes(48).toString('hex');
    const refreshDays = parseInt(process.env.JWT_REFRESH_EXPIRES_DAYS ?? '7', 10);
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + refreshDays);

    await this.prisma.refreshToken.create({
      data: { token: refreshToken, userId, expiresAt },
    });
    logFacebookAuthDb('refreshToken.create', { userId });

    return {
      accessToken,
      refreshToken,
      expiresIn: process.env.JWT_EXPIRES_IN ?? '15m',
      user: {
        id: user.id,
        email: user.email,
        roleName: user.role.name,
        permissions,
      },
    };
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
