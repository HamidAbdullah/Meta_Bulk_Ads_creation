import { ConfigService } from '@nestjs/config';
import { UnauthorizedException } from '@nestjs/common';
import { FirebaseIdTokenService } from './firebase-id-token.service';

describe('FirebaseIdTokenService Facebook provider enforcement', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
  });

  function serviceWithUser(user: Record<string, unknown>) {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ users: [user] }),
    }) as unknown as typeof fetch;
    return new FirebaseIdTokenService(
      new ConfigService({ NEXT_PUBLIC_FIREBASE_API_KEY: 'test-api-key' }),
    );
  }

  it('accepts a verified Facebook provider identity', async () => {
    const service = serviceWithUser({
      localId: 'firebase-1',
      email: 'facebook@example.test',
      providerUserInfo: [{ providerId: 'facebook.com', rawId: '12345' }],
    });

    await expect(
      service.verifyFacebookLogin({
        firebaseIdToken: 'id-token',
        firebaseUid: 'firebase-1',
        facebookUserId: '12345',
      }),
    ).resolves.toMatchObject({ firebaseUid: 'firebase-1', facebookUserId: '12345' });
  });

  it('rejects a valid Firebase identity that is not Facebook', async () => {
    const service = serviceWithUser({
      localId: 'firebase-1',
      providerUserInfo: [{ providerId: 'password', rawId: 'firebase-1' }],
    });

    await expect(
      service.verifyFacebookLogin({
        firebaseIdToken: 'id-token',
        firebaseUid: 'firebase-1',
        facebookUserId: '12345',
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rejects a mismatched Firebase UID or Facebook provider ID', async () => {
    const service = serviceWithUser({
      localId: 'firebase-1',
      providerUserInfo: [{ providerId: 'facebook.com', rawId: '99999' }],
    });

    await expect(
      service.verifyFacebookLogin({
        firebaseIdToken: 'id-token',
        firebaseUid: 'other-user',
        facebookUserId: '12345',
      }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });
});
