import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { JobStatus } from '@prisma/client';
import { metaQueueConfig } from '../../config/meta-queue.config';
import { PrismaService } from '../../prisma/prisma.service';
import { JobPipelineService } from './job-pipeline.service';
import { JobLogService } from '../jobs/job-log.service';
import { MetaRateLimitManager } from '../meta/meta-rate-limit-manager.service';
import { MetaAssetValidationService } from '../meta/meta-asset-validation.service';

const SYNC_PARALLEL = metaQueueConfig.syncParallel;

@Injectable()
export class SyncQueueOrchestratorService {
  private readonly logger = new Logger(SyncQueueOrchestratorService.name);
  private readonly running = new Set<string>();

  constructor(
    private prisma: PrismaService,
    private pipeline: JobPipelineService,
    private jobLog: JobLogService,
    private rateLimit: MetaRateLimitManager,
    private metaAssetValidation: MetaAssetValidationService,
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

    if (!groups.length) {
      await this.prisma.uploadJob.update({
        where: { id: jobId },
        data: { status: JobStatus.FAILED, lastError: 'No creative groups to process' },
      });
      throw new Error('No creative groups to process');
    }

    await this.prisma.uploadJob.update({
      where: { id: jobId },
      data: { status: JobStatus.PROCESSING },
    });

    await this.jobLog.log(jobId, `[sync] Processing ${groups.length} creatives`, {
      category: 'queue',
      metadata: { mode: 'sync', count: groups.length, parallelism: SYNC_PARALLEL },
    });

    this.logger.log(`[local] Processing ${groups.length} creatives for job ${jobId}`);
    this.runInBackground(jobId, groups.map((g) => g.id));
  }

  async cancelJob(jobId: string) {
    this.running.delete(jobId);
    this.logger.log(`[local] Cancelled job ${jobId}`);
  }

  async retryFailed(jobId: string) {
    const failed = await this.prisma.metaAd.findMany({
      where: { creativeGroup: { uploadJobId: jobId }, status: 'FAILED' },
      select: { creativeGroupId: true },
    });

    await this.prisma.uploadJob.update({
      where: { id: jobId },
      data: { status: JobStatus.PROCESSING, failedAds: 0 },
    });

    await this.prisma.metaAd.deleteMany({
      where: { creativeGroupId: { in: failed.map((f) => f.creativeGroupId) } },
    });

    this.runInBackground(jobId, failed.map((f) => f.creativeGroupId));
  }

  private runInBackground(jobId: string, groupIds: string[]) {
    if (this.running.has(jobId)) return;
    this.running.add(jobId);

    setImmediate(async () => {
      try {
        for (let i = 0; i < groupIds.length; i += SYNC_PARALLEL) {
          if (!this.running.has(jobId)) break;
          const batch = groupIds.slice(i, i + SYNC_PARALLEL);
          const job = await this.prisma.uploadJob.findUnique({ where: { id: jobId } });
          if (job?.status === 'CANCELLED') break;

          await Promise.all(
            batch.map(async (creativeGroupId) => {
              try {
                await this.pipeline.processCreativeGroup(jobId, creativeGroupId);
              } catch {
                // failure recorded in pipeline
              }
            }),
          );
        }
      } finally {
        this.running.delete(jobId);
      }
    });
  }
}
