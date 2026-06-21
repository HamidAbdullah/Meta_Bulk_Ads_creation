import { Injectable, Logger } from '@nestjs/common';
import { JobStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { JobPipelineService } from './job-pipeline.service';
import { JobLogService } from '../jobs/job-log.service';

const SYNC_PARALLEL = 5;

@Injectable()
export class SyncQueueOrchestratorService {
  private readonly logger = new Logger(SyncQueueOrchestratorService.name);
  private readonly running = new Set<string>();

  constructor(
    private prisma: PrismaService,
    private pipeline: JobPipelineService,
    private jobLog: JobLogService,
  ) {}

  async startJob(jobId: string) {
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
