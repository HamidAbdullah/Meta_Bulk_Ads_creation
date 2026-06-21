import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JobStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import { MetaApiService } from '../meta/meta-api.service';
import { MetaService } from '../meta/meta.service';
import { JobProgressGateway } from '../websocket/job-progress.gateway';
import { toJobProgress } from '../jobs/job-progress.util';
import { parseMetaApiError } from '@bulk-ads/shared';

@Injectable()
export class JobPipelineService {
  private readonly logger = new Logger(JobPipelineService.name);

  constructor(
    private prisma: PrismaService,
    private storage: StorageService,
    private metaApi: MetaApiService,
    private metaService: MetaService,
    private config: ConfigService,
    private progressGateway: JobProgressGateway,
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

    const accessToken = await this.metaService.getAccessToken(uploadJob.metaAccountId);

    await Promise.all(
      group.assets.map(async (asset) => {
        await this.prisma.asset.update({ where: { id: asset.id }, data: { uploadStatus: 'UPLOADING' } });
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
      }),
    );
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

    const accessToken = await this.metaService.getAccessToken(uploadJob.metaAccountId);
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
      this.progressGateway.emitProgress(jobId, toJobProgress({ ...job, status }));
    }
  }

  private async emitProgress(jobId: string) {
    const job = await this.prisma.uploadJob.findUnique({ where: { id: jobId } });
    if (job) this.progressGateway.emitProgress(jobId, toJobProgress(job));
  }
}
