import { AuthController } from './auth.controller';

describe('AuthController Facebook-only surface', () => {
  it('does not expose email/password or email-provider authentication handlers', () => {
    const prototype = AuthController.prototype as unknown as Record<string, unknown>;
    expect(prototype.register).toBeUndefined();
    expect(prototype.login).toBeUndefined();
    expect(prototype.firebaseEmailLogin).toBeUndefined();
    expect(prototype.facebookLogin).toEqual(expect.any(Function));
    expect(prototype.deleteAccount).toEqual(expect.any(Function));
    expect(prototype.facebookDataDeletion).toEqual(expect.any(Function));
    expect(prototype.facebookDeauthorization).toEqual(expect.any(Function));
  });
});
