import { Injectable, Logger } from '@nestjs/common';
import { JobStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { JobProgressGateway } from '../websocket/job-progress.gateway';
import { JobLogService } from '../jobs/job-log.service';
import { loadJobProgress } from '../jobs/job-progress.util';
import { CreditsService } from '../billing/credits.service';

@Injectable()
export class JobCompletionService {
  private readonly logger = new Logger(JobCompletionService.name);

  constructor(
    private prisma: PrismaService,
    private progressGateway: JobProgressGateway,
    private jobLog: JobLogService,
    private credits: CreditsService,
  ) {}

  async recordFailure(
    jobId: string,
    creativeGroupId: string,
    category: string,
    error: Error,
  ) {
    await this.prisma.metaAd.upsert({
      where: { creativeGroupId },
      update: {
        status: 'FAILED',
        errorMessage: error.message,
        errorCategory: category as never,
      },
      create: {
        creativeGroupId,
        status: 'FAILED',
        errorMessage: error.message,
        errorCategory: category as never,
      },
    });
    await this.prisma.uploadJob.update({
      where: { id: jobId },
      data: { failedAds: { increment: 1 } },
    });
    await this.jobLog.log(jobId, error.message, {
      level: 'ERROR',
      category,
      metadata: { creativeGroupId },
    });
    await this.checkCompletion(jobId);
  }

  async checkCompletion(jobId: string) {
    const job = await this.prisma.uploadJob.findUnique({ where: { id: jobId } });
    if (!job || job.totalCreatives <= 0) return;

    const processed = job.createdAds + job.failedAds;
    if (processed < job.totalCreatives) return;

    const status =
      job.failedAds === 0
        ? JobStatus.COMPLETED
        : job.createdAds === 0
          ? JobStatus.FAILED
          : JobStatus.PARTIALLY_FAILED;

    if (job.status === status) return;

    await this.prisma.uploadJob.update({
      where: { id: jobId },
      data: {
        status,
        completedAt: new Date(),
        lastError: status === JobStatus.COMPLETED ? null : job.lastError,
      },
    });

    await this.jobLog.log(jobId, `Job ${status.toLowerCase()}`, {
      category: 'job_completion',
      metadata: {
        createdAds: job.createdAds,
        failedAds: job.failedAds,
        totalCreatives: job.totalCreatives,
      },
    });

    if (job.organizationId) {
      await this.credits.refundJobRemainder({
        organizationId: job.organizationId,
        jobId,
      });
    }

    this.logger.log({
      jobId,
      status,
      createdAds: job.createdAds,
      failedAds: job.failedAds,
      totalCreatives: job.totalCreatives,
    });

    const progress = await loadJobProgress(this.prisma, jobId);
    if (progress) this.progressGateway.emitProgress(jobId, progress);
  }
}
