import { ForbiddenException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { Socket } from 'socket.io';
import { JobProgressGateway } from './job-progress.gateway';
import { OrganizationService } from '../organization/organization.service';

function mockSocket(overrides: Partial<Socket> = {}): Socket {
  const listeners: Record<string, unknown[]> = {};
  return {
    data: {},
    join: jest.fn(),
    leave: jest.fn(),
    emit: jest.fn(),
    disconnect: jest.fn(),
    handshake: { auth: {}, headers: {} },
    on: jest.fn(),
    ...overrides,
  } as unknown as Socket;
}

describe('JobProgressGateway', () => {
  let gateway: JobProgressGateway;
  let jwt: jest.Mocked<Pick<JwtService, 'verify'>>;
  let orgService: jest.Mocked<Pick<OrganizationService, 'assertJobInOrg'>>;

  beforeEach(() => {
    jwt = { verify: jest.fn() };
    orgService = { assertJobInOrg: jest.fn() };
    gateway = new JobProgressGateway(jwt as unknown as JwtService, orgService as unknown as OrganizationService);
  });

  describe('handleConnection', () => {
    it('disconnects when token is missing', async () => {
      const client = mockSocket();
      await gateway.handleConnection(client);
      expect(client.disconnect).toHaveBeenCalled();
    });

    it('disconnects when orgId is missing from JWT', async () => {
      jwt.verify.mockReturnValue({ sub: 'user-1' });
      const client = mockSocket();
      client.handshake.auth = { token: 'valid-token' };
      await gateway.handleConnection(client);
      expect(client.disconnect).toHaveBeenCalled();
    });

    it('stores orgId on successful auth', async () => {
      jwt.verify.mockReturnValue({ sub: 'user-1', orgId: 'org-a' });
      const client = mockSocket();
      client.handshake.auth = { token: 'valid-token' };
      await gateway.handleConnection(client);
      expect((client.data as { orgId?: string }).orgId).toBe('org-a');
      expect(client.disconnect).not.toHaveBeenCalled();
    });
  });

  describe('handleSubscribe', () => {
    it('rejects subscribe without org context', async () => {
      const client = mockSocket();
      await gateway.handleSubscribe(client, 'job-1');
      expect(client.emit).toHaveBeenCalledWith('error', { message: 'Unauthorized job subscription' });
      expect(client.join).not.toHaveBeenCalled();
    });

    it('rejects subscribe when job is outside organization', async () => {
      const client = mockSocket();
      (client.data as { orgId?: string }).orgId = 'org-a';
      orgService.assertJobInOrg.mockRejectedValue(new ForbiddenException());

      await gateway.handleSubscribe(client, 'job-other-org');

      expect(orgService.assertJobInOrg).toHaveBeenCalledWith('job-other-org', 'org-a');
      expect(client.emit).toHaveBeenCalledWith('error', {
        message: 'Job not found in your organization',
      });
      expect(client.join).not.toHaveBeenCalled();
    });

    it('joins room when job belongs to organization', async () => {
      const client = mockSocket();
      (client.data as { orgId?: string }).orgId = 'org-a';
      orgService.assertJobInOrg.mockResolvedValue(undefined);

      await gateway.handleSubscribe(client, 'job-1');

      expect(client.join).toHaveBeenCalledWith('job:job-1');
      expect(client.emit).not.toHaveBeenCalledWith('error', expect.anything());
    });
  });

  describe('handleUnsubscribe', () => {
    it('leaves job room', () => {
      const client = mockSocket();
      gateway.handleUnsubscribe(client, 'job-1');
      expect(client.leave).toHaveBeenCalledWith('job:job-1');
    });
  });
});
