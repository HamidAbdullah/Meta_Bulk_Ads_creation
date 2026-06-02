import { Injectable, Logger } from '@nestjs/common';
import { JobStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { JobPipelineService } from './job-pipeline.service';

@Injectable()
export class SyncQueueOrchestratorService {
  private readonly logger = new Logger(SyncQueueOrchestratorService.name);
  private readonly running = new Set<string>();

  constructor(
    private prisma: PrismaService,
    private pipeline: JobPipelineService,
  ) {}

  async startJob(jobId: string) {
    const groups = await this.prisma.creativeGroup.findMany({
      where: { uploadJobId: jobId },
      select: { id: true },
    });

    await this.prisma.uploadJob.update({
      where: { id: jobId },
      data: { status: JobStatus.PROCESSING },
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
        for (const creativeGroupId of groupIds) {
          if (!this.running.has(jobId)) break;
          const job = await this.prisma.uploadJob.findUnique({ where: { id: jobId } });
          if (job?.status === 'CANCELLED') break;
          try {
            await this.pipeline.processCreativeGroup(jobId, creativeGroupId);
          } catch {
            // failure recorded in pipeline
          }
        }
      } finally {
        this.running.delete(jobId);
      }
    });
  }
}
