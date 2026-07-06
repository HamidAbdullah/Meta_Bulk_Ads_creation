import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { QUEUE_NAMES } from '@bulk-ads/shared';
import { metaQueueConfig } from '../../config/meta-queue.config';
import { PrismaService } from '../../prisma/prisma.service';
import { JobStatus } from '@prisma/client';
import { JobLogService } from '../jobs/job-log.service';
import { MetaRateLimitManager } from '../meta/meta-rate-limit-manager.service';
import { MetaAssetValidationService } from '../meta/meta-asset-validation.service';

@Injectable()
export class BullQueueOrchestratorService {
  private readonly logger = new Logger(BullQueueOrchestratorService.name);

  constructor(
    private prisma: PrismaService,
    private jobLog: JobLogService,
    private rateLimit: MetaRateLimitManager,
    private metaAssetValidation: MetaAssetValidationService,
    @InjectQueue(QUEUE_NAMES.ASSET_UPLOAD) private assetQueue: Queue,
    @InjectQueue(QUEUE_NAMES.RETRY) private retryQueue: Queue,
  ) {}

  async startJob(jobId: string) {
    const uploadJob = await this.prisma.uploadJob.findUnique({
      where: { id: jobId },
      include: { metaAccount: true },
    });
    if (!uploadJob?.organizationId) {
      throw new Error(`Upload job ${jobId} not found`);
    }

    const assetValidation = await this.metaAssetValidation.validateForLaunch(
      uploadJob.organizationId,
      uploadJob.metaAccountId,
      uploadJob.userId,
    );
    if (!assetValidation.valid) {
      await this.prisma.uploadJob.update({
        where: { id: jobId },
        data: {
          status: JobStatus.FAILED,
          lastError: assetValidation.message,
        },
      });
      await this.jobLog.log(jobId, assetValidation.message, {
        category: 'launch',
        level: 'ERROR',
        metadata: { code: assetValidation.code, checks: assetValidation.checks },
      });
      throw new Error(assetValidation.message);
    }

    const metaAccountId = uploadJob.metaAccount?.metaAccountId;
    if (metaAccountId && !this.rateLimit.canAcceptNewJobs(metaAccountId)) {
      throw new ServiceUnavailableException(
        `Meta ad account ${metaAccountId} is at critical usage. Job launch is temporarily blocked until usage drops.`,
      );
    }

    const groups = await this.prisma.creativeGroup.findMany({
      where: { uploadJobId: jobId },
      select: { id: true },
    });

    if (groups.length === 0) {
      await this.prisma.uploadJob.update({
        where: { id: jobId },
        data: {
          status: JobStatus.FAILED,
          lastError: 'No creative groups to process',
          completedAt: new Date(),
        },
      });
      throw new Error('No creative groups to process');
    }

    await this.prisma.uploadJob.update({
      where: { id: jobId },
      data: { status: JobStatus.PROCESSING },
    });

    const batchSize = metaQueueConfig.queueBatchSize;
    for (let i = 0; i < groups.length; i += batchSize) {
      const batch = groups.slice(i, i + batchSize);
      await this.assetQueue.addBulk(
        batch.map((g) => ({
          name: 'upload-assets',
          data: { jobId, creativeGroupId: g.id },
          opts: {
            attempts: parseInt(process.env.META_MAX_RETRIES ?? '5', 10),
            backoff: { type: 'exponential', delay: 5000 },
          },
        })),
      );
    }

    await this.jobLog.log(jobId, `Queued ${groups.length} creative groups`, {
      category: 'queue',
      metadata: { queue: QUEUE_NAMES.ASSET_UPLOAD, count: groups.length },
    });

    this.logger.log({ jobId, count: groups.length }, 'Queued creative groups for processing');
  }

  async cancelJob(jobId: string) {
    this.logger.log(`Cancelled job ${jobId}`);
  }

  async retryFailed(jobId: string) {
    const failed = await this.prisma.metaAd.findMany({
      where: { creativeGroup: { uploadJobId: jobId }, status: 'FAILED' },
      include: { creativeGroup: true },
    });

    if (!failed.length) {
      throw new Error('No failed ads to retry');
    }

    for (const ad of failed) {
      await this.retryQueue.add('retry-ad', { jobId, creativeGroupId: ad.creativeGroupId });
    }

    await this.prisma.uploadJob.update({
      where: { id: jobId },
      data: { status: JobStatus.PROCESSING, failedAds: 0 },
    });

    await this.jobLog.log(jobId, `Retry queued for ${failed.length} failed creatives`, {
      category: 'retry',
      metadata: { count: failed.length },
    });
  }
}
