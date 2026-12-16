import { UnauthorizedException } from '@nestjs/common';
import { FacebookTokenValidationService } from './facebook-token-validation.service';

describe('FacebookTokenValidationService', () => {
  const dto = {
    accessToken: 'facebook-access-token-123456789',
    facebookUserId: '12345',
    firebaseIdToken: 'firebase-id-token',
    firebaseUid: 'firebase-user',
    name: 'Facebook User',
  } as never;

  it('supports a Facebook account with no email address', async () => {
    const firebase = { verifyFacebookLogin: jest.fn().mockResolvedValue({ firebaseUid: 'firebase-user', facebookUserId: '12345' }) };
    const meta = { getUserProfile: jest.fn().mockResolvedValue({ id: '12345', name: 'Facebook User' }) };
    const service = new FacebookTokenValidationService(meta as never, firebase as never);

    await expect(service.validateLogin(dto)).resolves.toMatchObject({
      facebookUserId: '12345',
      email: undefined,
      verifiedVia: ['firebase', 'graph_me'],
    });
  });

  it('rejects invalid or expired Firebase identity tokens', async () => {
    const firebase = {
      verifyFacebookLogin: jest.fn().mockRejectedValue(new UnauthorizedException('Invalid or expired Firebase ID token')),
    };
    const service = new FacebookTokenValidationService({} as never, firebase as never);

    await expect(service.validateLogin(dto)).rejects.toBeInstanceOf(UnauthorizedException);
  });
});
