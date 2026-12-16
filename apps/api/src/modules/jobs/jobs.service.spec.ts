import { JobsService } from './jobs.service';

describe('JobsService tenant isolation', () => {
  it('includes both organization and user scope when reading a job', async () => {
    const prisma = {
      uploadJob: {
        findFirst: jest.fn().mockResolvedValue({ id: 'job-1', organizationId: 'org-1', userId: 'user-1' }),
      },
    };
    const service = new JobsService(
      prisma as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    );

    await service.findOne('job-1', { id: 'user-1', orgId: 'org-1' } as never);
    expect(prisma.uploadJob.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'job-1', organizationId: 'org-1', userId: 'user-1' } }),
    );
  });
});
