import { ForbiddenException } from '@nestjs/common';
import { AdminController } from './admin.controller';

describe('AdminController authorization', () => {
  const audit = { log: jest.fn(), findAll: jest.fn() };
  const credits = { getHistory: jest.fn(), adminAdjust: jest.fn() };
  const controller = new AdminController(audit as never, credits as never);

  const user = (isPlatformSuperAdmin: boolean) => ({
    id: 'user-1',
    email: 'admin@example.test',
    roleId: 'role-1',
    roleName: 'USER',
    orgId: 'org-own',
    orgRole: 'ADMIN',
    orgName: 'Own org',
    permissions: ['platform:logs:read'],
    isPlatformSuperAdmin,
  });

  it('rejects non-platform users even when they have log-read permission', async () => {
    await expect(
      controller.adjustCredits(user(false), {
        organizationId: 'org-other',
        amount: 10,
        reason: 'test',
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(credits.adminAdjust).not.toHaveBeenCalled();
  });

  it('allows platform administrators to access another organization ledger', async () => {
    credits.getHistory.mockResolvedValueOnce({ items: [] });
    await controller.creditLedger(user(true), 'org-other');
    expect(credits.getHistory).toHaveBeenCalledWith('org-other', { page: 1, limit: 50 });
  });
});
