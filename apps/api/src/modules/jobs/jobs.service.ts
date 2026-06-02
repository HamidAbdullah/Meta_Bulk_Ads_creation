import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { JobStatus, PublishStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateJobDto } from './dto/create-job.dto';
import { QueueOrchestratorService } from '../queue/queue-orchestrator.service';
import { JobProgressGateway } from '../websocket/job-progress.gateway';
import { toJobProgress } from './job-progress.util';

@Injectable()
export class JobsService {
  constructor(
    private prisma: PrismaService,
    private queueOrchestrator: QueueOrchestratorService,
    private progressGateway: JobProgressGateway,
  ) {}

  async create(userId: string, dto: CreateJobDto) {
    const job = await this.prisma.uploadJob.create({
      data: {
        userId,
        metaAccountId: dto.metaAccountId,
        campaignId: dto.campaignId,
        adSetId: dto.adSetId,
        name: dto.name,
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

  async findAll(userId: string, roleName: string, query: { status?: JobStatus; page?: number; limit?: number }) {
    const page = query.page ?? 1;
    const limit = Math.min(query.limit ?? 20, 100);
    const where = roleName === 'ADMIN' ? {} : { userId };
    if (query.status) Object.assign(where, { status: query.status });

    const [items, total] = await Promise.all([
      this.prisma.uploadJob.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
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

  async findOne(id: string, userId: string, roleName: string) {
    const job = await this.prisma.uploadJob.findUnique({
      where: { id },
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
    if (roleName !== 'ADMIN' && job.userId !== userId) {
      throw new ForbiddenException();
    }
    return job;
  }

  async cancel(id: string, userId: string, roleName: string) {
    const job = await this.findOne(id, userId, roleName);
    if (job.status === JobStatus.COMPLETED || job.status === JobStatus.CANCELLED) {
      throw new BadRequestException('Job cannot be cancelled');
    }
    await this.queueOrchestrator.cancelJob(id);
    const updated = await this.prisma.uploadJob.update({
      where: { id },
      data: { status: JobStatus.CANCELLED, cancelledAt: new Date() },
    });
    this.progressGateway.emitProgress(id, toJobProgress(updated));
    return updated;
  }

  async retry(id: string, userId: string, roleName: string) {
    const job = await this.findOne(id, userId, roleName);
    if (job.status !== JobStatus.FAILED && job.status !== JobStatus.PARTIALLY_FAILED) {
      throw new BadRequestException('Only failed jobs can be retried');
    }
    await this.queueOrchestrator.retryFailed(id);
    return this.findOne(id, userId, roleName);
  }

  async getLogs(id: string, userId: string, roleName: string) {
    await this.findOne(id, userId, roleName);
    return this.prisma.jobLog.findMany({
      where: { uploadJobId: id },
      orderBy: { createdAt: 'desc' },
      take: 500,
    });
  }

  toProgress(job: Parameters<typeof toJobProgress>[0]) {
    return toJobProgress(job);
  }
}
