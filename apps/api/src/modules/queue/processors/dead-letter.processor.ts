import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import { Logger } from '@nestjs/common';
import { QUEUE_NAMES } from '@bulk-ads/shared';
import { PrismaService } from '../../../prisma/prisma.service';

@Processor(QUEUE_NAMES.DEAD_LETTER, { concurrency: 2 })
export class DeadLetterProcessor extends WorkerHost {
  private readonly logger = new Logger(DeadLetterProcessor.name);

  constructor(private prisma: PrismaService) {
    super();
  }

  async process(job: Job) {
    this.logger.error({ queue: job.queueName, data: job.data }, 'Dead letter job');
    await this.prisma.deadLetterJob.create({
      data: {
        queueName: job.queueName,
        jobId: job.id ?? 'unknown',
        payload: job.data as object,
        errorCategory: job.data?.errorCategory ?? 'UNKNOWN',
        errorMessage: job.failedReason ?? 'Unknown error',
        attempts: job.attemptsMade,
      },
    });
  }
}
