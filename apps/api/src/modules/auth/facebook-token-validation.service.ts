import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { MetaApiService } from '../meta/meta-api.service';
import { FirebaseIdTokenService } from './firebase-id-token.service';
import { FacebookAuthDto } from './dto/facebook-auth.dto';

export interface ValidatedFacebookIdentity {
  facebookUserId: string;
  name?: string;
  email?: string;
  pictureUrl?: string;
  verifiedVia: ('firebase' | 'graph_me')[];
  warnings: string[];
}

@Injectable()
export class FacebookTokenValidationService {
  private readonly logger = new Logger(FacebookTokenValidationService.name);

  constructor(
    private metaApi: MetaApiService,
    private firebaseIdToken: FirebaseIdTokenService,
  ) {}

  /** Verify Firebase provider identity and the Facebook Graph user token. */
  async validateLogin(dto: FacebookAuthDto): Promise<ValidatedFacebookIdentity> {
    const verifiedVia: ValidatedFacebookIdentity['verifiedVia'] = [];
    const warnings: string[] = [];

    await this.firebaseIdToken.verifyFacebookLogin({
      firebaseIdToken: dto.firebaseIdToken,
      firebaseUid: dto.firebaseUid,
      facebookUserId: dto.facebookUserId,
    });
    verifiedVia.push('firebase');

    try {
      const me = await this.metaApi.getUserProfile(dto.accessToken);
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
      this.logger.warn({ graphError: raw }, 'GET /me failed for legacy Facebook login');
      throw new UnauthorizedException('Facebook access token could not be validated with Graph API /me');
    }
  }
}
