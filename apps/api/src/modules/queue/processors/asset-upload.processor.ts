import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import { Logger } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { MediaType } from '@prisma/client';
import { QUEUE_NAMES, parseMetaApiError } from '@bulk-ads/shared';
import { metaQueueConfig } from '../../../config/meta-queue.config';
import { PrismaService } from '../../../prisma/prisma.service';
import { StorageService } from '../../storage/storage.service';
import { MetaApiService } from '../../meta/meta-api.service';
import { MetaService } from '../../meta/meta.service';
import { MetaImageCacheService } from '../../meta/meta-image-cache.service';
import { extractVideoThumbnail } from '../../meta/video-thumbnail.util';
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
    const isVideo = uploadJob.mediaType === MediaType.VIDEO;

    for (const asset of group.assets) {
      await this.prisma.asset.update({
        where: { id: asset.id },
        data: { uploadStatus: 'UPLOADING' },
      });
      await this.jobLog.log(
        jobId,
        `Uploading ${isVideo ? 'video' : 'image'} ${asset.filename} (${asset.type}) for creative ${group.index}`,
        {
          category: 'asset_upload',
          metadata: {
            creativeGroupId,
            assetId: asset.id,
            type: asset.type,
            filename: asset.filename,
            mediaType: uploadJob.mediaType,
            bytes: asset.fileSize,
          },
        },
      );
      await this.jobsService.emitProgress(jobId);

      const relative = asset.localPath ?? `${asset.type}/${asset.filename}`;

      try {
        if (isVideo) {
          const { filePath, cleanup } = await this.storage.materializeLocalFile(
            uploadJob.storagePath!,
            relative,
          );
          try {
            const video = await this.metaApi.uploadVideo(
              accessToken,
              metaAccountId,
              filePath,
              asset.filename,
            );
            const thumbBuffer = await extractVideoThumbnail(filePath);
            const thumbName = `${asset.filename.replace(/\.[^.]+$/, '')}_thumb.jpg`;
            let thumbHash: string | null = null;
            if (orgId) {
              thumbHash = await this.imageCache.lookup(orgId, metaAccountId, thumbBuffer);
            }
            if (!thumbHash) {
              const uploaded = await this.metaApi.uploadImage(
                accessToken,
                metaAccountId,
                thumbBuffer,
                thumbName,
              );
              thumbHash = uploaded.hash;
              if (orgId) {
                await this.imageCache.store(orgId, metaAccountId, thumbBuffer, thumbHash, thumbName);
              }
            }

            await this.prisma.asset.update({
              where: { id: asset.id },
              data: {
                uploadStatus: 'UPLOADED',
                metaVideoId: video.id,
                metaImageHash: thumbHash,
              },
            });
            await this.jobLog.log(
              jobId,
              `Uploaded video ${asset.filename} → ${video.id}`,
              {
                category: 'asset_upload',
                metadata: {
                  creativeGroupId,
                  assetId: asset.id,
                  metaVideoId: video.id,
                  metaImageHash: thumbHash,
                },
              },
            );
          } finally {
            await cleanup();
          }
        } else {
          const buffer = await this.storage.readFile(uploadJob.storagePath!, relative);

          let hash: string | null = null;
          if (orgId) {
            hash = await this.imageCache.lookup(orgId, metaAccountId, buffer);
          }

          if (!hash) {
            const result = await this.metaApi.uploadImage(
              accessToken,
              metaAccountId,
              buffer,
              asset.filename,
            );
            hash = result.hash;
            if (orgId) {
              await this.imageCache.store(orgId, metaAccountId, buffer, hash, asset.filename);
            }
          }

          await this.prisma.asset.update({
            where: { id: asset.id },
            data: { uploadStatus: 'UPLOADED', metaImageHash: hash },
          });
          await this.jobLog.log(
            jobId,
            `Uploaded image ${asset.filename} → hash ${hash?.slice(0, 12)}…`,
            {
              category: 'asset_upload',
              metadata: { creativeGroupId, assetId: asset.id, metaImageHash: hash },
            },
          );
        }
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        await this.prisma.asset.update({
          where: { id: asset.id },
          data: { uploadStatus: 'FAILED', errorMessage: message },
        });
        await this.jobLog.log(jobId, `Failed uploading ${asset.filename}: ${message}`, {
          category: 'asset_upload',
          level: 'ERROR',
          metadata: { creativeGroupId, assetId: asset.id },
        });
        await this.jobsService.emitProgress(jobId);
        throw err;
      }

      await this.jobsService.emitProgress(jobId);
    }

    await this.jobLog.log(
      jobId,
      `${isVideo ? 'Videos' : 'Images'} uploaded for creative ${group.index}`,
      {
        category: 'asset_upload',
        metadata: { creativeGroupId, durationMs: Date.now() - startedAt, mediaType: uploadJob.mediaType },
      },
    );

    await this.creativeQueue.add('create-creative', { jobId, creativeGroupId });
  }

  async onCompleted(job: Job<AssetUploadPayload>) {
    await this.jobsService.emitProgress(job.data.jobId);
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
    await this.jobsService.emitProgress(job.data.jobId);
  }
}
