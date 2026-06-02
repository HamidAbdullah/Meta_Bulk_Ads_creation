import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import { Logger } from '@nestjs/common';
import { QUEUE_NAMES } from '@bulk-ads/shared';
import { PrismaService } from '../../../prisma/prisma.service';
import { StorageService } from '../../storage/storage.service';
import { MetaApiService } from '../../meta/meta-api.service';
import { MetaService } from '../../meta/meta.service';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { JobProgressGateway } from '../../websocket/job-progress.gateway';
import { JobsService } from '../../jobs/jobs.service';

interface AssetUploadPayload {
  jobId: string;
  creativeGroupId: string;
}

@Processor(QUEUE_NAMES.ASSET_UPLOAD, { concurrency: 10 })
export class AssetUploadProcessor extends WorkerHost {
  private readonly logger = new Logger(AssetUploadProcessor.name);

  constructor(
    private prisma: PrismaService,
    private storage: StorageService,
    private metaApi: MetaApiService,
    private metaService: MetaService,
    @InjectQueue(QUEUE_NAMES.CREATIVE) private creativeQueue: Queue,
    private progressGateway: JobProgressGateway,
    private jobsService: JobsService,
  ) {
    super();
  }

  async process(job: Job<AssetUploadPayload>) {
    const { jobId, creativeGroupId } = job.data;
    const uploadJob = await this.prisma.uploadJob.findUnique({
      where: { id: jobId },
      include: { metaAccount: true, creativeGroups: { where: { id: creativeGroupId }, include: { assets: true } } },
    });
    if (!uploadJob || uploadJob.status === 'CANCELLED') return;

    const group = uploadJob.creativeGroups[0];
    if (!group) return;

    const accessToken = await this.metaService.getAccessToken(uploadJob.metaAccountId);

    for (const asset of group.assets) {
      await this.prisma.asset.update({
        where: { id: asset.id },
        data: { uploadStatus: 'UPLOADING' },
      });

      try {
        const buffer = await this.storage.readFile(
          uploadJob.storagePath!,
          asset.localPath ?? `${asset.type}/${asset.filename}`,
        );
        const result = await this.metaApi.uploadImage(
          accessToken,
          uploadJob.metaAccount.metaAccountId,
          buffer,
          asset.filename,
        );
        await this.prisma.asset.update({
          where: { id: asset.id },
          data: { uploadStatus: 'UPLOADED', metaImageHash: result.hash },
        });
      } catch (error) {
        await this.prisma.asset.update({
          where: { id: asset.id },
          data: { uploadStatus: 'FAILED', errorMessage: String(error) },
        });
        throw error;
      }
    }

    await this.creativeQueue.add('create-creative', { jobId, creativeGroupId });
  }

  async onCompleted(job: Job<AssetUploadPayload>) {
    await this.emitProgress(job.data.jobId);
  }

  async onFailed(job: Job<AssetUploadPayload>, error: Error) {
    this.logger.error({ jobId: job.data.jobId, error: error.message });
    await this.handleFailure(job.data.jobId, job.data.creativeGroupId, 'ASSET_UPLOAD', error);
    await this.emitProgress(job.data.jobId);
  }

  private async handleFailure(
    jobId: string,
    creativeGroupId: string,
    category: string,
    error: Error,
  ) {
    await this.prisma.metaAd.upsert({
      where: { creativeGroupId },
      update: { status: 'FAILED', errorMessage: error.message, errorCategory: category as never },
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
  }

  private async emitProgress(jobId: string) {
    const job = await this.prisma.uploadJob.findUnique({ where: { id: jobId } });
    if (job) this.progressGateway.emitProgress(jobId, this.jobsService.toProgress(job));
  }
}
