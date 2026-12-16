import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import { Logger } from '@nestjs/common';
import { QUEUE_NAMES, parseMetaApiError } from '@bulk-ads/shared';
import { metaQueueConfig } from '../../../config/meta-queue.config';
import { PrismaService } from '../../../prisma/prisma.service';
import { MetaApiService } from '../../meta/meta-api.service';
import { MetaService } from '../../meta/meta.service';
import { JobsService } from '../../jobs/jobs.service';
import { JobCompletionService } from '../job-completion.service';
import { JobLogService } from '../../jobs/job-log.service';
import { CreditsService } from '../../billing/credits.service';

interface AdCreationPayload {
  jobId: string;
  creativeGroupId: string;
}

@Processor(QUEUE_NAMES.AD_CREATION, { concurrency: metaQueueConfig.adCreationConcurrency })
export class AdCreationProcessor extends WorkerHost {
  private readonly logger = new Logger(AdCreationProcessor.name);

  constructor(
    private prisma: PrismaService,
    private metaApi: MetaApiService,
    private metaService: MetaService,
    private jobsService: JobsService,
    private jobCompletion: JobCompletionService,
    private jobLog: JobLogService,
    private credits: CreditsService,
  ) {
    super();
  }

  async process(job: Job<AdCreationPayload>) {
    const { jobId, creativeGroupId } = job.data;
    const startedAt = Date.now();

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

    const accessToken = await this.metaService.getAccessToken(uploadJob.metaAccountId, uploadJob.userId);
    const status = uploadJob.publishStatus === 'PUBLISH' ? 'ACTIVE' : 'PAUSED';

    const result = await this.metaApi.createAd(accessToken, uploadJob.metaAccount.metaAccountId, {
      name: `${uploadJob.name} - Ad ${group.index}`,
      adSetId: uploadJob.adSet.metaAdSetId,
      creativeId,
      status,
    });

    await this.prisma.metaAd.upsert({
      where: { creativeGroupId },
      update: {
        metaAdId: result.id,
        status: uploadJob.publishStatus === 'PUBLISH' ? 'PUBLISHED' : 'DRAFT',
      },
      create: {
        organizationId: uploadJob.organizationId ?? undefined,
        creativeGroupId,
        metaAdId: result.id,
        status: uploadJob.publishStatus === 'PUBLISH' ? 'PUBLISHED' : 'DRAFT',
      },
    });

    await this.prisma.uploadJob.update({
      where: { id: jobId },
      data: { createdAds: { increment: 1 } },
    });

    if (uploadJob.organizationId) {
      await this.credits.commitCreative({
        organizationId: uploadJob.organizationId,
        jobId,
        creativeGroupId,
        mediaType: uploadJob.mediaType,
      });
    }

    await this.jobLog.log(jobId, `Meta ad created for ${group.index}`, {
      category: 'ad_creation',
      metadata: { creativeGroupId, metaAdId: result.id, durationMs: Date.now() - startedAt },
    });

    await this.jobsService.emitProgress(jobId);
    await this.jobCompletion.checkCompletion(jobId);
  }

  async onFailed(job: Job<AdCreationPayload>, error: Error) {
    const friendly = parseMetaApiError(error);
    const message = friendly.fix
      ? `${friendly.title}: ${friendly.message} — ${friendly.fix}`
      : error.message;
    this.logger.error({ error: message });
    await this.jobCompletion.recordFailure(
      job.data.jobId,
      job.data.creativeGroupId,
      'AD_CREATION',
      new Error(message),
    );
  }
}
