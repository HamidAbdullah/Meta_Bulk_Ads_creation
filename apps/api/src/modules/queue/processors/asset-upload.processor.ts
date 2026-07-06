import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import { Logger } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { QUEUE_NAMES, parseMetaApiError } from '@bulk-ads/shared';
import { metaQueueConfig } from '../../../config/meta-queue.config';
import { PrismaService } from '../../../prisma/prisma.service';
import { StorageService } from '../../storage/storage.service';
import { MetaApiService } from '../../meta/meta-api.service';
import { MetaService } from '../../meta/meta.service';
import { MetaImageCacheService } from '../../meta/meta-image-cache.service';
import { JobProgressGateway } from '../../websocket/job-progress.gateway';
import { JobsService } from '../../jobs/jobs.service';
import { JobCompletionService } from '../job-completion.service';
import { JobLogService } from '../../jobs/job-log.service';

interface AssetUploadPayload {
  jobId: string;
  creativeGroupId: string;
}

@Processor(QUEUE_NAMES.ASSET_UPLOAD, { concurrency: metaQueueConfig.assetUploadConcurrency })
export class AssetUploadProcessor extends WorkerHost {
  private readonly logger = new Logger(AssetUploadProcessor.name);

  constructor(
    private prisma: PrismaService,
    private storage: StorageService,
    private metaApi: MetaApiService,
    private metaService: MetaService,
    private imageCache: MetaImageCacheService,
    @InjectQueue(QUEUE_NAMES.CREATIVE) private creativeQueue: Queue,
    private progressGateway: JobProgressGateway,
    private jobsService: JobsService,
    private jobCompletion: JobCompletionService,
    private jobLog: JobLogService,
  ) {
    super();
  }

  async process(job: Job<AssetUploadPayload>) {
    const { jobId, creativeGroupId } = job.data;
    const startedAt = Date.now();

    const uploadJob = await this.prisma.uploadJob.findUnique({
      where: { id: jobId },
      include: {
        metaAccount: true,
        creativeGroups: { where: { id: creativeGroupId }, include: { assets: true } },
      },
    });
    if (!uploadJob || uploadJob.status === 'CANCELLED') return;

    const group = uploadJob.creativeGroups[0];
    if (!group) return;

    const accessToken = await this.metaService.getAccessToken(uploadJob.metaAccountId, uploadJob.userId);
    const orgId = uploadJob.organizationId;
    const metaAccountId = uploadJob.metaAccount.metaAccountId;

    await Promise.all(
      group.assets.map(async (asset) => {
        await this.prisma.asset.update({
          where: { id: asset.id },
          data: { uploadStatus: 'UPLOADING' },
        });

        const buffer = await this.storage.readFile(
          uploadJob.storagePath!,
          asset.localPath ?? `${asset.type}/${asset.filename}`,
        );

        let hash: string | null = null;
        if (orgId) {
          hash = await this.imageCache.lookup(orgId, metaAccountId, buffer);
        }

        if (!hash) {
          const result = await this.metaApi.uploadImage(accessToken, metaAccountId, buffer, asset.filename);
          hash = result.hash;
          if (orgId) {
            await this.imageCache.store(orgId, metaAccountId, buffer, hash, asset.filename);
          }
        }

        await this.prisma.asset.update({
          where: { id: asset.id },
          data: { uploadStatus: 'UPLOADED', metaImageHash: hash },
        });
      }),
    );

    await this.jobLog.log(jobId, `Assets uploaded for creative ${group.index}`, {
      category: 'asset_upload',
      metadata: { creativeGroupId, durationMs: Date.now() - startedAt },
    });

    await this.creativeQueue.add('create-creative', { jobId, creativeGroupId });
  }

  async onCompleted(job: Job<AssetUploadPayload>) {
    await this.emitProgress(job.data.jobId);
  }

  async onFailed(job: Job<AssetUploadPayload>, error: Error) {
    const friendly = parseMetaApiError(error);
    const message = friendly.fix
      ? `${friendly.title}: ${friendly.message} — ${friendly.fix}`
      : error.message;
    this.logger.error({ jobId: job.data.jobId, error: message });
    await this.jobCompletion.recordFailure(
      job.data.jobId,
      job.data.creativeGroupId,
      'ASSET_UPLOAD',
      new Error(message),
    );
    await this.emitProgress(job.data.jobId);
  }

  private async emitProgress(jobId: string) {
    const job = await this.prisma.uploadJob.findUnique({ where: { id: jobId } });
    if (job) this.progressGateway.emitProgress(jobId, this.jobsService.toProgress(job));
  }
}
