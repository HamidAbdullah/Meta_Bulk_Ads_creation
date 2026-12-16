import { BadRequestException } from '@nestjs/common';
import { CampaignsController } from './campaigns.controller';

describe('CampaignsController route integrity', () => {
  const service = { createAdSet: jest.fn() };
  const controller = new CampaignsController(service as never);
  const user = { id: 'user-1', orgId: 'org-1' } as never;
  const dto = { campaignId: 'campaign-body' } as never;

  it('rejects a route/body campaign mismatch before calling the service', () => {
    expect(() => controller.createAdSet(user, 'campaign-route', dto)).toThrow(BadRequestException);
    expect(service.createAdSet).not.toHaveBeenCalled();
  });

  it('passes matching campaign identifiers to the service', () => {
    controller.createAdSet(user, 'campaign-body', dto);
    expect(service.createAdSet).toHaveBeenCalledWith(user, dto);
  });
});
