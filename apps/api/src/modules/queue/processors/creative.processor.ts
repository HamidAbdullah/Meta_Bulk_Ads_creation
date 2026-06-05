import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Job, Queue } from 'bullmq';
import { InjectQueue } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { QUEUE_NAMES } from '@bulk-ads/shared';
import { PrismaService } from '../../../prisma/prisma.service';
import { MetaApiService } from '../../meta/meta-api.service';
import { MetaService } from '../../meta/meta.service';

interface CreativePayload {
  jobId: string;
  creativeGroupId: string;
}

@Processor(QUEUE_NAMES.CREATIVE, { concurrency: 5 })
export class CreativeProcessor extends WorkerHost {
  private readonly logger = new Logger(CreativeProcessor.name);

  constructor(
    private prisma: PrismaService,
    private metaApi: MetaApiService,
    private metaService: MetaService,
    @InjectQueue(QUEUE_NAMES.AD_CREATION) private adQueue: Queue,
  ) {
    super();
  }

  async process(job: Job<CreativePayload>) {
    const { jobId, creativeGroupId } = job.data;
    const uploadJob = await this.prisma.uploadJob.findUnique({
      where: { id: jobId },
      include: {
        metaAccount: true,
        creativeGroups: { where: { id: creativeGroupId }, include: { assets: true } },
      },
    });
    if (!uploadJob) return;

    const group = uploadJob.creativeGroups[0];
    const hashes = {
      square: group.assets.find((a) => a.type === 'SQUARE')?.metaImageHash,
      story: group.assets.find((a) => a.type === 'STORY')?.metaImageHash,
      landscape: group.assets.find((a) => a.type === 'LANDSCAPE')?.metaImageHash,
    };
    if (!hashes.square || !hashes.story || !hashes.landscape) {
      throw new Error('Missing image hashes');
    }

    const accessToken = await this.metaService.getAccessToken(uploadJob.metaAccountId);
    const pageId = await this.metaService.getPageId(uploadJob.organizationId ?? undefined);
    const instagramUserId = await this.metaService.resolveInstagramUserId(
      accessToken,
      uploadJob.organizationId ?? undefined,
    );

    const result = await this.metaApi.createAdCreative(accessToken, uploadJob.metaAccount.metaAccountId, {
      name: `${uploadJob.name} - Creative ${group.index}`,
      pageId,
      instagramUserId,
      link: uploadJob.destinationUrl,
      message: uploadJob.primaryText,
      headline: uploadJob.headline,
      description: uploadJob.description,
      callToAction: uploadJob.cta,
      imageHashes: { square: hashes.square, story: hashes.story, landscape: hashes.landscape },
    });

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

    await this.adQueue.add('create-ad', { jobId, creativeGroupId });
  }

  async onFailed(job: Job<CreativePayload>, error: Error) {
    this.logger.error({ creativeGroupId: job.data.creativeGroupId, error: error.message });
    await this.prisma.metaAd.upsert({
      where: { creativeGroupId: job.data.creativeGroupId },
      update: { status: 'FAILED', errorMessage: error.message, errorCategory: 'CREATIVE_CREATION' },
      create: {
        creativeGroupId: job.data.creativeGroupId,
        status: 'FAILED',
        errorMessage: error.message,
        errorCategory: 'CREATIVE_CREATION',
      },
    });
    await this.prisma.uploadJob.update({
      where: { id: job.data.jobId },
      data: { failedAds: { increment: 1 } },
    });
  }
}
