import { Injectable, Logger } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { QUEUE_NAMES } from '@bulk-ads/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { JobStatus } from '@prisma/client';

@Injectable()
export class BullQueueOrchestratorService {
  private readonly logger = new Logger(BullQueueOrchestratorService.name);

  constructor(
    private prisma: PrismaService,
    @InjectQueue(QUEUE_NAMES.ASSET_UPLOAD) private assetQueue: Queue,
    @InjectQueue(QUEUE_NAMES.RETRY) private retryQueue: Queue,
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

    const batchSize = 50;
    for (let i = 0; i < groups.length; i += batchSize) {
      const batch = groups.slice(i, i + batchSize);
      await this.assetQueue.addBulk(
        batch.map((g) => ({
          name: 'upload-assets',
          data: { jobId, creativeGroupId: g.id },
          opts: { attempts: 5, backoff: { type: 'exponential', delay: 2000 } },
        })),
      );
    }

    this.logger.log(`Queued ${groups.length} creative groups for job ${jobId}`);
  }

  async cancelJob(jobId: string) {
    this.logger.log(`Cancelled job ${jobId}`);
  }

  async retryFailed(jobId: string) {
    const failed = await this.prisma.metaAd.findMany({
      where: { creativeGroup: { uploadJobId: jobId }, status: 'FAILED' },
      include: { creativeGroup: true },
    });

    for (const ad of failed) {
      await this.retryQueue.add('retry-ad', { jobId, creativeGroupId: ad.creativeGroupId });
    }

    await this.prisma.uploadJob.update({
      where: { id: jobId },
      data: { status: JobStatus.PROCESSING },
    });
  }
}
