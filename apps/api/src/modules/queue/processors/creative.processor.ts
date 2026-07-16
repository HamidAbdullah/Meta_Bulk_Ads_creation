import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Job, Queue } from 'bullmq';
import { InjectQueue } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { QUEUE_NAMES, parseMetaApiError } from '@bulk-ads/shared';
import { metaQueueConfig } from '../../../config/meta-queue.config';
import { PrismaService } from '../../../prisma/prisma.service';
import { MetaApiService } from '../../meta/meta-api.service';
import { MetaService } from '../../meta/meta.service';
import { describePlacementCreativeAssets } from '../../meta/meta-creative.builder';
import { JobCompletionService } from '../job-completion.service';
import { JobLogService } from '../../jobs/job-log.service';

interface CreativePayload {
  jobId: string;
  creativeGroupId: string;
}

@Processor(QUEUE_NAMES.CREATIVE, { concurrency: metaQueueConfig.creativeConcurrency })
export class CreativeProcessor extends WorkerHost {
  private readonly logger = new Logger(CreativeProcessor.name);

  constructor(
    private prisma: PrismaService,
    private metaApi: MetaApiService,
    private metaService: MetaService,
    @InjectQueue(QUEUE_NAMES.AD_CREATION) private adQueue: Queue,
    private jobCompletion: JobCompletionService,
    private jobLog: JobLogService,
  ) {
    super();
  }

  async process(job: Job<CreativePayload>) {
    const { jobId, creativeGroupId } = job.data;
    const startedAt = Date.now();

    const uploadJob = await this.prisma.uploadJob.findUnique({
      where: { id: jobId },
      include: {
        metaAccount: true,
        creativeGroups: { where: { id: creativeGroupId }, include: { assets: true } },
      },
    });
    if (!uploadJob) return;

    const group = uploadJob.creativeGroups[0];
    const isVideo = uploadJob.mediaType === 'VIDEO';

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
        throw new Error(
          `Missing video ids for creative ${group.index}: square=${!!videoIds.square} vertical=${!!videoIds.story} horizontal=${!!videoIds.landscape}`,
        );
      }
      if (!imageHashes.square || !imageHashes.story || !imageHashes.landscape) {
        throw new Error(
          `Missing video thumbnail hashes for creative ${group.index}`,
        );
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

    const assetDebug = describePlacementCreativeAssets({
      index: group.index,
      assets: group.assets,
      imageHashes: resolvedHashes,
    });
    this.logger.log({
      msg: `Creative #${group.index} placement assets`,
      jobId,
      creativeGroupId,
      mediaType: uploadJob.mediaType,
      videoIds: isVideo ? videoIds : undefined,
      ...assetDebug,
    });
    await this.jobLog.log(jobId, `Creative ${group.index} placement assets resolved`, {
      category: 'creative_creation',
      metadata: { ...assetDebug, mediaType: uploadJob.mediaType, videoIds: isVideo ? videoIds : undefined },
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

    await this.jobLog.log(jobId, `Meta creative created for ${group.index}`, {
      category: 'creative_creation',
      metadata: {
        creativeGroupId,
        metaCreativeId: result.id,
        durationMs: Date.now() - startedAt,
        mediaType: uploadJob.mediaType,
        squareHash: resolvedHashes.square,
        verticalHash: resolvedHashes.story,
        horizontalHash: resolvedHashes.landscape,
        ...(isVideo ? { videoIds } : {}),
      },
    });

    await this.adQueue.add('create-ad', { jobId, creativeGroupId });
  }

  async onFailed(job: Job<CreativePayload>, error: Error) {
    const friendly = parseMetaApiError(error);
    const message = friendly.fix
      ? `${friendly.title}: ${friendly.message} — ${friendly.fix}`
      : error.message;
    this.logger.error({ creativeGroupId: job.data.creativeGroupId, error: message });
    await this.jobCompletion.recordFailure(
      job.data.jobId,
      job.data.creativeGroupId,
      'CREATIVE_CREATION',
      new Error(message),
    );
  }
}
