import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

interface FirebaseLookupProvider {
  providerId?: string;
  rawId?: string;
  federatedId?: string;
}

interface FirebaseLookupUser {
  localId?: string;
  email?: string;
  displayName?: string;
  emailVerified?: boolean;
  providerUserInfo?: FirebaseLookupProvider[];
}

interface FirebaseLookupResponse {
  users?: FirebaseLookupUser[];
  error?: { message?: string };
}

@Injectable()
export class FirebaseIdTokenService {
  private readonly logger = new Logger(FirebaseIdTokenService.name);

  constructor(private config: ConfigService) {}

  private getApiKey(): string {
    const apiKey = this.config.get<string>('NEXT_PUBLIC_FIREBASE_API_KEY')?.trim();
    if (!apiKey) {
      throw new UnauthorizedException(
        'NEXT_PUBLIC_FIREBASE_API_KEY is not configured on the API server.',
      );
    }
    return apiKey;
  }

  private async lookupIdToken(idToken: string): Promise<FirebaseLookupUser> {
    const apiKey = this.getApiKey();
    const url = `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken }),
    });

    const body = (await res.json()) as FirebaseLookupResponse;

    if (!res.ok) {
      this.logger.warn(
        { status: res.status, error: body.error?.message },
        'Firebase ID token lookup failed',
      );
      throw new UnauthorizedException(
        body.error?.message ?? 'Invalid or expired Firebase ID token',
      );
    }

    const user = body.users?.[0];
    if (!user?.localId) {
      throw new UnauthorizedException('Firebase user not found for this token');
    }

    return user;
  }

  /**
   * Verify a Firebase email/password ID token via Identity Toolkit.
   */
  async verifyIdToken(idToken: string): Promise<{
    firebaseUid: string;
    email?: string;
    displayName?: string;
    emailVerified?: boolean;
  }> {
    const user = await this.lookupIdToken(idToken);

    return {
      firebaseUid: user.localId!,
      email: user.email,
      displayName: user.displayName,
      emailVerified: user.emailVerified,
    };
  }

  /**
   * Verify Firebase ID token via Identity Toolkit (no Meta app secret required).
   */
  async verifyFacebookLogin(params: {
    firebaseIdToken: string;
    firebaseUid: string;
    facebookUserId: string;
  }): Promise<{ firebaseUid: string; facebookUserId: string; email?: string }> {
    const user = await this.lookupIdToken(params.firebaseIdToken);

    if (user.localId !== params.firebaseUid) {
      throw new UnauthorizedException('Firebase UID does not match ID token');
    }

    const facebook = user.providerUserInfo?.find((p) => p.providerId === 'facebook.com');
    const linkedFacebookId = facebook?.rawId ?? facebook?.federatedId;
    if (!linkedFacebookId || linkedFacebookId !== params.facebookUserId) {
      throw new UnauthorizedException(
        'Facebook user ID does not match Firebase Facebook provider',
      );
    }

    this.logger.log(
      { firebaseUid: user.localId, facebookUserId: linkedFacebookId },
      'Firebase ID token verified for Facebook login',
    );

    return {
      firebaseUid: user.localId,
      facebookUserId: linkedFacebookId,
      email: user.email,
    };
  }
}
