import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Job, Queue } from 'bullmq';
import { InjectQueue } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { QUEUE_NAMES } from '@bulk-ads/shared';
import { PrismaService } from '../../../prisma/prisma.service';
import { MetaApiService } from '../../meta/meta-api.service';
import { MetaService } from '../../meta/meta.service';
import { JobProgressGateway } from '../../websocket/job-progress.gateway';
import { JobsService } from '../../jobs/jobs.service';

interface AdCreationPayload {
  jobId: string;
  creativeGroupId: string;
}

@Processor(QUEUE_NAMES.AD_CREATION, { concurrency: 5 })
export class AdCreationProcessor extends WorkerHost {
  private readonly logger = new Logger(AdCreationProcessor.name);

  constructor(
    private prisma: PrismaService,
    private metaApi: MetaApiService,
    private metaService: MetaService,
    @InjectQueue(QUEUE_NAMES.PUBLISH) private publishQueue: Queue,
    private progressGateway: JobProgressGateway,
    private jobsService: JobsService,
  ) {
    super();
  }

  async process(job: Job<AdCreationPayload>) {
    const { jobId, creativeGroupId } = job.data;
    const uploadJob = await this.prisma.uploadJob.findUnique({
      where: { id: jobId },
      include: {
        metaAccount: true,
        adSet: true,
        creativeGroups: {
          where: { id: creativeGroupId },
          include: { metaCreative: true },
        },
      },
    });
    if (!uploadJob) return;

    const group = uploadJob.creativeGroups[0];
    const creativeId = group.metaCreative?.metaCreativeId;
    if (!creativeId) throw new Error('Creative not found');

    const accessToken = await this.metaService.getAccessToken(uploadJob.metaAccountId);
    const status = uploadJob.publishStatus === 'PUBLISH' ? 'ACTIVE' : 'PAUSED';

    const result = await this.metaApi.createAd(accessToken, uploadJob.metaAccount.metaAccountId, {
      name: `${uploadJob.name} - Ad ${group.index}`,
      adSetId: uploadJob.adSet.metaAdSetId,
      creativeId,
      status,
    });

    await this.prisma.metaAd.upsert({
      where: { creativeGroupId },
      update: { metaAdId: result.id, status: uploadJob.publishStatus === 'PUBLISH' ? 'PUBLISHED' : 'DRAFT' },
      create: {
        creativeGroupId,
        metaAdId: result.id,
        status: uploadJob.publishStatus === 'PUBLISH' ? 'PUBLISHED' : 'DRAFT',
      },
    });

    await this.prisma.uploadJob.update({
      where: { id: jobId },
      data: { createdAds: { increment: 1 } },
    });

    const updated = await this.prisma.uploadJob.findUnique({ where: { id: jobId } });
    if (updated) {
      this.progressGateway.emitProgress(jobId, this.jobsService.toProgress(updated));
      await this.checkJobCompletion(jobId);
    }
  }

  async onFailed(job: Job<AdCreationPayload>, error: Error) {
    this.logger.error({ error: error.message });
    await this.prisma.metaAd.upsert({
      where: { creativeGroupId: job.data.creativeGroupId },
      update: { status: 'FAILED', errorMessage: error.message, errorCategory: 'AD_CREATION' },
      create: {
        creativeGroupId: job.data.creativeGroupId,
        status: 'FAILED',
        errorMessage: error.message,
        errorCategory: 'AD_CREATION',
      },
    });
    await this.prisma.uploadJob.update({
      where: { id: job.data.jobId },
      data: { failedAds: { increment: 1 } },
    });
    await this.checkJobCompletion(job.data.jobId);
  }

  private async checkJobCompletion(jobId: string) {
    const job = await this.prisma.uploadJob.findUnique({ where: { id: jobId } });
    if (!job) return;
    const processed = job.createdAds + job.failedAds;
    if (processed >= job.totalCreatives) {
      const status =
        job.failedAds === 0
          ? 'COMPLETED'
          : job.createdAds === 0
            ? 'FAILED'
            : 'PARTIALLY_FAILED';
      await this.prisma.uploadJob.update({
        where: { id: jobId },
        data: { status, completedAt: new Date() },
      });
      this.progressGateway.emitProgress(jobId, this.jobsService.toProgress({ ...job, status }));
    }
  }
}
