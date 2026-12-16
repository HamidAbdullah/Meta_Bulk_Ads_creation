import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JobStatus, MediaType } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import { MetaApiService } from '../meta/meta-api.service';
import { MetaService } from '../meta/meta.service';
import { MetaImageCacheService } from '../meta/meta-image-cache.service';
import { extractVideoThumbnail } from '../meta/video-thumbnail.util';
import { JobProgressGateway } from '../websocket/job-progress.gateway';
import { loadJobProgress } from '../jobs/job-progress.util';
import { JobLogService } from '../jobs/job-log.service';
import { parseMetaApiError } from '@bulk-ads/shared';
import { describePlacementCreativeAssets } from '../meta/meta-creative.builder';
import { CreditsService } from '../billing/credits.service';

@Injectable()
export class JobPipelineService {
  private readonly logger = new Logger(JobPipelineService.name);

  constructor(
    private prisma: PrismaService,
    private storage: StorageService,
    private metaApi: MetaApiService,
    private metaService: MetaService,
    private imageCache: MetaImageCacheService,
    private config: ConfigService,
    private progressGateway: JobProgressGateway,
    private jobLog: JobLogService,
    private credits: CreditsService,
  ) {}

  async processCreativeGroup(jobId: string, creativeGroupId: string): Promise<void> {
    try {
      await this.uploadAssets(jobId, creativeGroupId);
      await this.createCreative(jobId, creativeGroupId);
      await this.createAd(jobId, creativeGroupId);
    } catch (error) {
      await this.handleFailure(jobId, creativeGroupId, 'UNKNOWN', error as Error);
      throw error;
    }
  }

  private async uploadAssets(jobId: string, creativeGroupId: string) {
    const uploadJob = await this.prisma.uploadJob.findUnique({
      where: { id: jobId },
      include: { metaAccount: true, creativeGroups: { where: { id: creativeGroupId }, include: { assets: true } } },
    });
    if (!uploadJob || uploadJob.status === 'CANCELLED') return;

    const group = uploadJob.creativeGroups[0];
    if (!group) return;

    const accessToken = await this.metaService.getAccessToken(uploadJob.metaAccountId, uploadJob.userId);
    const orgId = uploadJob.organizationId;
    const metaAccountId = uploadJob.metaAccount.metaAccountId;
    const isVideo = uploadJob.mediaType === MediaType.VIDEO;

    for (const asset of group.assets) {
      await this.prisma.asset.update({ where: { id: asset.id }, data: { uploadStatus: 'UPLOADING' } });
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
      await this.emitProgress(jobId);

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
            let thumbHash: string | null = orgId
              ? await this.imageCache.lookup(orgId, metaAccountId, thumbBuffer)
              : null;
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
            await this.jobLog.log(jobId, `Uploaded video ${asset.filename} → ${video.id}`, {
              category: 'asset_upload',
              metadata: {
                creativeGroupId,
                assetId: asset.id,
                metaVideoId: video.id,
                metaImageHash: thumbHash,
              },
            });
          } finally {
            await cleanup();
          }
        } else {
          const buffer = await this.storage.readFile(uploadJob.storagePath!, relative);

          let hash: string | null = orgId
            ? await this.imageCache.lookup(orgId, metaAccountId, buffer)
            : null;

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
        await this.emitProgress(jobId);
        throw err;
      }

      await this.emitProgress(jobId);
    }
  }

  private async createCreative(jobId: string, creativeGroupId: string) {
    const uploadJob = await this.prisma.uploadJob.findUnique({
      where: { id: jobId },
      include: {
        metaAccount: true,
        creativeGroups: { where: { id: creativeGroupId }, include: { assets: true } },
      },
    });
    if (!uploadJob) return;

    const group = uploadJob.creativeGroups[0];
    const isVideo = uploadJob.mediaType === MediaType.VIDEO;
    const imageHashes = {
      square: group.assets.find((a) => a.type === 'SQUARE')?.metaImageHash,
      story: group.assets.find((a) => a.type === 'STORY')?.metaImageHash,
      landscape: group.assets.find((a) => a.type === 'LANDSCAPE')?.metaImageHash,
    };
    const videoIds = {
      square: group.assets.find((a) => a.type === 'SQUARE')?.metaVideoId,
      story: group.assets.find((a) => a.type === 'STORY')?.metaVideoId,
      landscape: group.assets.find((a) => a.type === 'LANDSCAPE')?.metaVideoId,
    };

    if (isVideo) {
      if (!videoIds.square || !videoIds.story || !videoIds.landscape) {
        throw new Error(`Missing video ids for creative ${group.index}`);
      }
      if (!imageHashes.square || !imageHashes.story || !imageHashes.landscape) {
        throw new Error(`Missing video thumbnail hashes for creative ${group.index}`);
      }
    } else if (!imageHashes.square || !imageHashes.story || !imageHashes.landscape) {
      throw new Error(
        `Missing image hashes for creative ${group.index}: square=${!!imageHashes.square} vertical=${!!imageHashes.story} horizontal=${!!imageHashes.landscape}`,
      );
    }

    const resolvedHashes = {
      square: imageHashes.square!,
      story: imageHashes.story!,
      landscape: imageHashes.landscape!,
    };

    this.logger.log({
      msg: `Creative #${group.index} placement assets`,
      jobId,
      creativeGroupId,
      mediaType: uploadJob.mediaType,
      ...describePlacementCreativeAssets({
        index: group.index,
        assets: group.assets,
        imageHashes: resolvedHashes,
      }),
    });

    const accessToken = await this.metaService.getAccessToken(uploadJob.metaAccountId, uploadJob.userId);
    const creativeParams = await this.metaService.buildUploadCreativeParams(
      accessToken,
      uploadJob.organizationId ?? undefined,
      uploadJob.metaAccountId,
      {
        name: `${uploadJob.name} - Creative ${group.index}`,
        link: uploadJob.destinationUrl,
        message: uploadJob.primaryText,
        headline: uploadJob.headline,
        description: uploadJob.description,
        callToAction: uploadJob.cta,
        imageHashes: resolvedHashes,
        ...(isVideo
          ? {
              videoIds: {
                square: videoIds.square!,
                story: videoIds.story!,
                landscape: videoIds.landscape!,
              },
              thumbnailHashes: resolvedHashes,
            }
          : {}),
      },
    );

    const result = await this.metaApi.createAdCreative(
      accessToken,
      uploadJob.metaAccount.metaAccountId,
      creativeParams,
    );

    await this.prisma.metaCreative.upsert({
      where: { creativeGroupId },
      update: { metaCreativeId: result.id, status: 'CREATED' },
      create: {
        organizationId: uploadJob.organizationId ?? undefined,
        creativeGroupId,
        metaCreativeId: result.id,
        status: 'CREATED',
      },
    });
  }

  private async createAd(jobId: string, creativeGroupId: string) {
    const uploadJob = await this.prisma.uploadJob.findUnique({
      where: { id: jobId },
      include: {
        metaAccount: true,
        adSet: true,
        creativeGroups: { where: { id: creativeGroupId }, include: { metaCreative: true } },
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
      update: { metaAdId: result.id, status: uploadJob.publishStatus === 'PUBLISH' ? 'PUBLISHED' : 'DRAFT' },
      create: {
        organizationId: uploadJob.organizationId ?? undefined,
        creativeGroupId,
        metaAdId: result.id,
        status: uploadJob.publishStatus === 'PUBLISH' ? 'PUBLISHED' : 'DRAFT',
      },
    });

    await this.prisma.uploadJob.update({ where: { id: jobId }, data: { createdAds: { increment: 1 } } });

    if (uploadJob.organizationId) {
      await this.credits.commitCreative({
        organizationId: uploadJob.organizationId,
        jobId,
        creativeGroupId,
        mediaType: uploadJob.mediaType,
      });
    }

    await this.emitProgress(jobId);
    await this.checkJobCompletion(jobId);
  }

  private async handleFailure(jobId: string, creativeGroupId: string, category: string, error: Error) {
    const friendly = parseMetaApiError(error);
    const message = friendly.fix
      ? `${friendly.title}: ${friendly.message} — ${friendly.fix}`
      : `${friendly.title}: ${friendly.message}`;
    this.logger.error({ jobId, creativeGroupId, error: message, code: friendly.code });
    await this.prisma.metaAd.upsert({
      where: { creativeGroupId },
      update: { status: 'FAILED', errorMessage: message, errorCategory: category as never },
      create: {
        creativeGroupId,
        status: 'FAILED',
        errorMessage: message,
        errorCategory: category as never,
      },
    });
    await this.prisma.uploadJob.update({ where: { id: jobId }, data: { failedAds: { increment: 1 } } });
    await this.emitProgress(jobId);
    await this.checkJobCompletion(jobId);
  }

  private async checkJobCompletion(jobId: string) {
    const job = await this.prisma.uploadJob.findUnique({ where: { id: jobId } });
    if (!job) return;
    const processed = job.createdAds + job.failedAds;
    if (processed >= job.totalCreatives && job.totalCreatives > 0) {
      const status =
        job.failedAds === 0 ? JobStatus.COMPLETED : job.createdAds === 0 ? JobStatus.FAILED : JobStatus.PARTIALLY_FAILED;
      await this.prisma.uploadJob.update({
        where: { id: jobId },
        data: { status, completedAt: new Date() },
      });
      if (job.organizationId && job.failedAds > 0) {
        await this.credits.refundJobRemainder({
          organizationId: job.organizationId,
          jobId,
        });
      } else if (job.organizationId && status === JobStatus.COMPLETED) {
        // Release any dust left in reserved from rounding/idempotency.
        await this.credits.refundJobRemainder({
          organizationId: job.organizationId,
          jobId,
        });
      }
      const progress = await loadJobProgress(this.prisma, jobId);
      if (progress) this.progressGateway.emitProgress(jobId, progress);
    }
  }

  private async emitProgress(jobId: string) {
    const progress = await loadJobProgress(this.prisma, jobId);
    if (progress) this.progressGateway.emitProgress(jobId, progress);
  }
}
