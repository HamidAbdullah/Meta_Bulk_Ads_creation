import {
  Injectable,
  NotFoundException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { JobStatus, MediaType, PublishStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateJobDto } from './dto/create-job.dto';
import { QueueOrchestratorService } from '../queue/queue-orchestrator.service';
import { JobProgressGateway } from '../websocket/job-progress.gateway';
import { MetaObjectiveService } from '../meta/meta-objective.service';
import { parseOptionalMetaAccountDbId } from '../meta/meta-account-id.util';
import { loadJobProgress, toJobProgress } from './job-progress.util';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import { CreditsService } from '../billing/credits.service';

@Injectable()
export class JobsService {
  private readonly logger = new Logger(JobsService.name);

  constructor(
    private prisma: PrismaService,
    private queueOrchestrator: QueueOrchestratorService,
    private progressGateway: JobProgressGateway,
    private metaObjectiveService: MetaObjectiveService,
    private credits: CreditsService,
  ) {}

  async create(user: AuthUser, dto: CreateJobDto) {
    await this.credits.assertFeature(user.orgId, 'bulkUpload');
    const metaAccount = await this.prisma.metaAccount.findFirst({
      where: { id: dto.metaAccountId, organizationId: user.orgId, userId: user.id, isActive: true },
    });
    if (!metaAccount) throw new NotFoundException('Meta account not found in your organization');

    const objectiveCheck = await this.metaObjectiveService.validateCompatibility(
      user.orgId,
      dto.campaignId,
      dto.adSetId,
      dto.cta,
      dto.destinationUrl,
      true,
      user.id,
    );
    if (!objectiveCheck.compatible) {
      throw new BadRequestException(
        objectiveCheck.message ?? 'Campaign objective is not compatible with website traffic ads',
      );
    }

    const job = await this.prisma.uploadJob.create({
      data: {
        organizationId: user.orgId,
        userId: user.id,
        metaAccountId: dto.metaAccountId,
        campaignId: dto.campaignId,
        adSetId: dto.adSetId,
        name: dto.name,
        mediaType: dto.mediaType as MediaType,
        publishStatus: dto.publishStatus as PublishStatus,
        primaryText: dto.primaryText,
        headline: dto.headline,
        description: dto.description,
        cta: dto.cta,
        destinationUrl: dto.destinationUrl,
        status: JobStatus.PENDING,
      },
    });
    return job;
  }

  async findAll(
    user: AuthUser,
    query: { status?: JobStatus; page?: number; limit?: number; metaAccountId?: string; search?: string },
  ) {
    const page = Math.max(1, Number(query.page) || 1);
    const limit = Math.min(Math.max(1, Number(query.limit) || 20), 100);
    const skip = (page - 1) * limit;
    const where: Record<string, unknown> = { organizationId: user.orgId, userId: user.id };
    if (query.status) Object.assign(where, { status: query.status });
    const accountDbId = parseOptionalMetaAccountDbId(query.metaAccountId, this.logger, 'jobs.list');
    if (accountDbId) Object.assign(where, { metaAccountId: accountDbId });
    if (query.search?.trim()) {
      Object.assign(where, {
        OR: [
          { name: { contains: query.search.trim() } },
          { campaign: { name: { contains: query.search.trim() } } },
          { metaAccount: { accountName: { contains: query.search.trim() } } },
        ],
      });
    }

    const [items, total] = await Promise.all([
      this.prisma.uploadJob.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
        include: {
          campaign: { select: { name: true } },
          adSet: { select: { name: true } },
          metaAccount: { select: { accountName: true } },
        },
      }),
      this.prisma.uploadJob.count({ where }),
    ]);

    return { items, total, page, limit, pages: Math.ceil(total / limit) };
  }

  async findOne(id: string, user: AuthUser) {
    const job = await this.prisma.uploadJob.findFirst({
      where: { id, organizationId: user.orgId, userId: user.id },
      include: {
        creativeGroups: {
          include: { assets: true, metaCreative: true, metaAd: true },
          orderBy: { index: 'asc' },
        },
        campaign: true,
        adSet: true,
        metaAccount: { select: { id: true, accountName: true, metaAccountId: true } },
        jobLogs: { orderBy: { createdAt: 'desc' }, take: 100 },
      },
    });
    if (!job) throw new NotFoundException('Job not found');
    return job;
  }

  async cancel(id: string, user: AuthUser) {
    const job = await this.findOne(id, user);
    if (job.status === JobStatus.CANCELLED) {
      return job;
    }
    if (job.status === JobStatus.COMPLETED) {
      throw new BadRequestException('Completed jobs cannot be cancelled');
    }
    await this.queueOrchestrator.cancelJob(id);
    if (job.organizationId) {
      await this.credits.refundJobRemainder({
        organizationId: job.organizationId,
        jobId: id,
      });
    }
    const updated = await this.prisma.uploadJob.update({
      where: { id },
      data: { status: JobStatus.CANCELLED, cancelledAt: new Date() },
    });
    const progress = await loadJobProgress(this.prisma, id);
    if (progress) this.progressGateway.emitProgress(id, progress);
    return updated;
  }

  async retry(id: string, user: AuthUser) {
    const job = await this.findOne(id, user);
    const canRetry =
      job.status === JobStatus.FAILED ||
      job.status === JobStatus.PARTIALLY_FAILED ||
      (job.failedAds > 0 &&
        job.status !== JobStatus.CANCELLED &&
        job.status !== JobStatus.COMPLETED);

    if (!canRetry) {
      throw new BadRequestException(
        `Only failed jobs can be retried (status: ${job.status}, failed ads: ${job.failedAds})`,
      );
    }

    await this.queueOrchestrator.retryFailed(id);
    return this.findOne(id, user);
  }

  async getLogs(id: string, user: AuthUser) {
    await this.findOne(id, user);
    return this.prisma.jobLog.findMany({
      where: { uploadJobId: id },
      orderBy: { createdAt: 'desc' },
      take: 500,
    });
  }

  async listDrafts(user: AuthUser, metaAccountId?: string) {
    const accountDbId = parseOptionalMetaAccountDbId(metaAccountId, this.logger, 'jobs.drafts');
    const where: Record<string, unknown> = {
      organizationId: user.orgId,
      userId: user.id,
      status: {
        in: [
          JobStatus.PENDING,
          JobStatus.VALID_WITH_WARNINGS,
          JobStatus.FAILED,
          JobStatus.PARTIALLY_FAILED,
          JobStatus.VALIDATION_FAILED,
        ],
      },
    };
    if (accountDbId) where.metaAccountId = accountDbId;

    return this.prisma.uploadJob.findMany({
      where,
      orderBy: { updatedAt: 'desc' },
      take: 50,
      select: {
        id: true,
        name: true,
        status: true,
        lastError: true,
        draftCheckpoint: true,
        wizardState: true,
        totalCreatives: true,
        storagePath: true,
        validationReport: true,
        updatedAt: true,
        createdAt: true,
      },
    });
  }

  async resume(id: string, user: AuthUser) {
    const job = await this.findOne(id, user);
    if (!job.storagePath || !job.validationReport) {
      throw new BadRequestException('Draft is missing uploads or validation. Re-run validation first.');
    }
    if (job.status === JobStatus.PROCESSING || job.status === JobStatus.QUEUED) {
      throw new BadRequestException('Job is already processing');
    }

    const report = job.validationReport as { valid?: boolean; status?: string };
    if (!report.valid || report.status === 'INVALID') {
      throw new BadRequestException('Validation must pass before resume');
    }

    await this.prisma.uploadJob.update({
      where: { id },
      data: {
        status: JobStatus.QUEUED,
        createdAds: 0,
        failedAds: 0,
        lastError: null,
        draftCheckpoint: {
          ...(typeof job.draftCheckpoint === 'object' && job.draftCheckpoint !== null
            ? (job.draftCheckpoint as Record<string, unknown>)
            : {}),
          step: 'resumed',
          resumedAt: new Date().toISOString(),
        },
      },
    });

    await this.queueOrchestrator.startJob(id);
    return this.findOne(id, user);
  }

  toProgress(job: Parameters<typeof toJobProgress>[0]) {
    return toJobProgress(job);
  }

  async emitProgress(jobId: string) {
    const progress = await loadJobProgress(this.prisma, jobId);
    if (progress) this.progressGateway.emitProgress(jobId, progress);
  }
}
