import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Job, Queue } from 'bullmq';
import { InjectQueue } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { QUEUE_NAMES } from '@bulk-ads/shared';
import { metaQueueConfig } from '../../../config/meta-queue.config';
import { PrismaService } from '../../../prisma/prisma.service';

interface RetryPayload {
  jobId: string;
  creativeGroupId: string;
}

@Processor(QUEUE_NAMES.RETRY, { concurrency: metaQueueConfig.retryConcurrency })
export class RetryProcessor extends WorkerHost {
  private readonly logger = new Logger(RetryProcessor.name);

  constructor(
    private prisma: PrismaService,
    @InjectQueue(QUEUE_NAMES.ASSET_UPLOAD) private assetQueue: Queue,
  ) {
    super();
  }

  async process(job: Job<RetryPayload>) {
    const { jobId, creativeGroupId } = job.data;
    this.logger.log({ jobId, creativeGroupId }, 'Retrying failed creative group');

    await this.prisma.metaAd.deleteMany({ where: { creativeGroupId } });
    await this.prisma.metaCreative.deleteMany({ where: { creativeGroupId } });
    await this.prisma.asset.updateMany({
      where: { creativeGroupId },
      data: {
        uploadStatus: 'PENDING',
        metaImageHash: null,
        metaVideoId: null,
        errorMessage: null,
      },
    });

    await this.assetQueue.add('upload-assets', { jobId, creativeGroupId }, {
      attempts: 5,
      backoff: { type: 'exponential', delay: 2000 },
    });
  }
}
