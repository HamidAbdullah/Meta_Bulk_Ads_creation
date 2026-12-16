import { FacebookAuthService } from './facebook-auth.service';

describe('FacebookAuthService identity provisioning', () => {
  function serviceWith(prisma: Record<string, unknown>, config: Record<string, unknown> = {}) {
    return new FacebookAuthService(
      prisma as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      config as never,
      {} as never,
    );
  }

  it('reuses the existing user when the Facebook provider ID already exists', async () => {
    const findFirst = jest.fn().mockResolvedValue({ userId: 'existing-user' });
    const user = { upsert: jest.fn() };
    const service = serviceWith({ facebookAccount: { findFirst }, user });

    const result = await (service as unknown as { findOrCreateUser: (id: string, name?: string) => Promise<string> })
      .findOrCreateUser('12345', 'Facebook User');

    expect(result).toBe('existing-user');
    expect(user.upsert).not.toHaveBeenCalled();
  });

  it('does not merge a new Facebook ID by matching email', async () => {
    const userUpsert = jest.fn().mockResolvedValue({ id: 'new-user' });
    const service = serviceWith({
      facebookAccount: { findFirst: jest.fn().mockResolvedValue(null) },
      role: { findUnique: jest.fn().mockResolvedValue({ id: 'operator-role' }) },
      user: { upsert: userUpsert },
    });

    await (service as unknown as { findOrCreateUser: (id: string, name?: string) => Promise<string> })
      .findOrCreateUser('67890', 'New Facebook User');

    expect(userUpsert).toHaveBeenCalledWith(expect.objectContaining({
      where: { email: 'fb_67890@facebook.bulkads.local' },
    }));
  });

  it('rejects unsigned Meta data-deletion callbacks', async () => {
    const service = serviceWith({}, {
      get: jest.fn((key: string) => key === 'META_APP_SECRET' ? 'test-secret' : undefined),
    });

    await expect(service.processDataDeletionCallback('not-a-signed-request'))
      .rejects.toThrow('Invalid Meta signed_request');
  });
});
