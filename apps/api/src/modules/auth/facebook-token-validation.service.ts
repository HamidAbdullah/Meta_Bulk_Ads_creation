import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import {
  META_AUTH_ERROR_CODES,
  META_AUTH_MESSAGES,
  metaAuthMessageFromGraph,
  missingMetaLoginScopes,
} from '@bulk-ads/shared';
import { MetaApiService } from '../meta/meta-api.service';
import type { MetaAppCredentials } from '../meta/meta-app-credentials.service';
import { FirebaseIdTokenService } from './firebase-id-token.service';
import { FacebookAuthDto } from './dto/facebook-auth.dto';
import { isMockMeta } from '../../config/local.config';
import { metaGraphAuthHint, parseMetaGraphError } from './facebook-auth.errors';

export interface ValidatedFacebookIdentity {
  facebookUserId: string;
  name?: string;
  email?: string;
  pictureUrl?: string;
  verifiedVia: ('firebase' | 'graph_me' | 'debug_token')[];
  warnings: string[];
}

@Injectable()
export class FacebookTokenValidationService {
  private readonly logger = new Logger(FacebookTokenValidationService.name);

  constructor(
    private metaApi: MetaApiService,
    private firebaseIdToken: FirebaseIdTokenService,
  ) {}

  /**
   * Validates any Facebook user dynamically (not tied to developer account).
   * Firebase ID token is required; Meta Graph checks are best-effort (never block login).
   */
  async validateLogin(
    dto: FacebookAuthDto,
    credentials: MetaAppCredentials,
  ): Promise<ValidatedFacebookIdentity> {
    const verifiedVia: ValidatedFacebookIdentity['verifiedVia'] = [];
    const warnings: string[] = [];

    const identityFromDto = (): ValidatedFacebookIdentity => ({
      facebookUserId: dto.facebookUserId,
      name: dto.name,
      email: dto.email,
      pictureUrl: dto.avatar ?? dto.pictureUrl,
      verifiedVia,
      warnings,
    });

    // Skip all external API calls when running in mock mode (local dev without real Meta creds)
    if (isMockMeta()) {
      verifiedVia.push('firebase');
      return identityFromDto();
    }

    await this.firebaseIdToken.verifyFacebookLogin({
      firebaseIdToken: dto.firebaseIdToken,
      firebaseUid: dto.firebaseUid,
      facebookUserId: dto.facebookUserId,
    });
    verifiedVia.push('firebase');

    let graphUserId = dto.facebookUserId;

    try {
      const inspected = await this.metaApi.inspectAccessToken(dto.accessToken, credentials);
      if (!inspected.isValid) {
        warnings.push(META_AUTH_MESSAGES.TOKEN_INVALID.message);
        this.logger.warn('debug_token marked token invalid; continuing after Firebase verification');
      } else {
        verifiedVia.push('debug_token');

        if (inspected.appId && inspected.appId !== credentials.appId) {
          warnings.push(
            `Facebook token was issued by Meta app ${inspected.appId}, but META_APP_ID is ${credentials.appId}. ` +
              'Align Firebase Authentication → Facebook with the same App ID as .env.',
          );
          this.logger.warn(
            { tokenAppId: inspected.appId, configuredAppId: credentials.appId },
            'Meta app ID mismatch',
          );
        }

        if (inspected.userId && inspected.userId !== dto.facebookUserId) {
          throw new UnauthorizedException('Facebook user ID does not match access token');
        }
        graphUserId = inspected.userId ?? dto.facebookUserId;

        const missingScopes = missingMetaLoginScopes(inspected.scopes);
        if (missingScopes.length) {
          warnings.push(
            `Facebook token is missing scopes: ${missingScopes.join(', ')}. Reconnect and approve all permissions, or set NEXT_PUBLIC_FACEBOOK_LOGIN_CONFIG_ID in Meta Login for Business.`,
          );
          this.logger.warn({ granted: inspected.scopes, missingScopes }, 'Facebook token missing marketing scopes');
        }
      }
    } catch (err) {
      if (err instanceof UnauthorizedException) {
        throw err;
      }
      const raw = err instanceof Error ? err.message : String(err);
      const friendly = metaAuthMessageFromGraph(raw);
      const hint =
        friendly?.fix ??
        metaGraphAuthHint(raw) ??
        'Meta could not inspect the Facebook token. Usually META_APP_SECRET does not match Firebase Facebook App Secret — login can still succeed; fix .env to sync ad accounts.';

      this.logger.warn({ graphError: raw, hint }, 'debug_token failed after Firebase verification');
      warnings.push(friendly?.fix ? `${friendly.message} ${friendly.fix}` : friendly?.message ?? hint);
      graphUserId = dto.facebookUserId;
    }

    try {
      const me = await this.metaApi.getUserProfile(dto.accessToken, credentials);
      verifiedVia.push('graph_me');
      if (me.id !== dto.facebookUserId) {
        throw new UnauthorizedException('Facebook user ID does not match Graph API /me');
      }
      return {
        facebookUserId: me.id,
        name: dto.name ?? me.name,
        email: dto.email ?? me.email,
        pictureUrl: dto.avatar ?? dto.pictureUrl ?? me.picture?.data?.url,
        verifiedVia,
        warnings,
      };
    } catch (err) {
      if (err instanceof UnauthorizedException) {
        throw err;
      }
      const raw = err instanceof Error ? err.message : String(err);
      const graph = parseMetaGraphError(raw);
      const friendly = metaAuthMessageFromGraph(raw);
      const hint =
        friendly?.fix ??
        metaGraphAuthHint(graph.graphMessage ?? raw) ??
        'Graph /me failed after Firebase login. Fix META_APP_ID and META_APP_SECRET in .env (must match Firebase Facebook provider).';

      this.logger.warn({ hint, graphUserId, graphError: raw }, 'GET /me failed; continuing with Firebase-verified identity');
      warnings.push(friendly?.fix ? `${friendly.message} ${friendly.fix}` : friendly?.message ?? hint);

      return {
        facebookUserId: graphUserId,
        name: dto.name,
        email: dto.email,
        pictureUrl: dto.avatar ?? dto.pictureUrl,
        verifiedVia,
        warnings,
      };
    }
  }
}
