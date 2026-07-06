import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { JobStatus, PublishStatus } from '@prisma/client';
import type { ValidationReport } from '@bulk-ads/shared';
import { parseMetaApiError } from '@bulk-ads/shared';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import { ValidationService } from '../validation/validation.service';
import { QueueOrchestratorService } from '../queue/queue-orchestrator.service';
import { MetaObjectiveService } from '../meta/meta-objective.service';
import { MetaAssetValidationService } from '../meta/meta-asset-validation.service';
import { JobLogService } from '../jobs/job-log.service';
import { LaunchJobDto } from './dto/launch-job.dto';

const LAUNCHABLE_STATUSES: JobStatus[] = [
  JobStatus.PENDING,
  JobStatus.VALIDATION_FAILED,
  JobStatus.FAILED,
  JobStatus.PARTIALLY_FAILED,
];

@Injectable()
export class UploadService {
  private readonly logger = new Logger(UploadService.name);

  constructor(
    private prisma: PrismaService,
    private storage: StorageService,
    private validation: ValidationService,
    private queueOrchestrator: QueueOrchestratorService,
    private metaObjectiveService: MetaObjectiveService,
    private metaAssetValidation: MetaAssetValidationService,
    private jobLog: JobLogService,
  ) {}

  async validateUpload(
    jobId: string,
    user: AuthUser,
    files: Express.Multer.File[],
    relativePaths?: string[],
  ) {
    const job = await this.getJobForOrg(jobId, user.orgId, user.id);
    await this.prisma.uploadJob.update({
      where: { id: jobId },
      data: { status: JobStatus.VALIDATING },
    });

    await this.jobLog.log(jobId, 'Validation started', {
      category: 'validation',
      metadata: { fileCount: files.length },
    });

    try {
      const report = await this.validation.validateFromUpload(files, relativePaths);
      const objectiveCheck = await this.metaObjectiveService.validateJob(user.orgId, user.id, {
        campaignId: job.campaignId,
        adSetId: job.adSetId,
        cta: job.cta,
        destinationUrl: job.destinationUrl,
      });
      const mergedReport = this.mergeObjectiveIntoReport(report, objectiveCheck);
      const storagePath = await this.storage.saveJobFolder(jobId, files);

      await this.prisma.uploadJob.update({
        where: { id: jobId },
        data: {
          validationReport: mergedReport as object,
          storagePath,
          status: mergedReport.valid ? JobStatus.PENDING : JobStatus.VALIDATION_FAILED,
          lastError: mergedReport.valid ? null : 'Validation failed',
          draftCheckpoint: {
            step: 'validated',
            validatedAt: new Date().toISOString(),
          },
        },
      });

      if (mergedReport.valid) {
        await this.persistCreativeGroups(jobId, user.orgId, storagePath, mergedReport);
      }

      await this.jobLog.log(jobId, mergedReport.valid ? 'Validation passed' : 'Validation failed', {
        category: 'validation',
        level: mergedReport.valid ? 'INFO' : 'WARN',
        metadata: {
          totalCreatives: mergedReport.totalCreatives,
          validCount: mergedReport.validCount,
        },
      });

      return { jobId, report: mergedReport, storagePath };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await this.prisma.uploadJob.update({
        where: { id: jobId },
        data: { status: JobStatus.VALIDATION_FAILED, lastError: message },
      });
      await this.jobLog.log(jobId, message, { category: 'validation', level: 'ERROR' });
      throw error;
    }
  }

  async launch(jobId: string, user: AuthUser, dto: LaunchJobDto) {
    const startedAt = Date.now();
    this.logger.log({ jobId, orgId: user.orgId, publishStatus: dto.publishStatus }, 'Launch requested');

    const job = await this.getJobForOrg(jobId, user.orgId, user.id);

    if (job.status === JobStatus.PROCESSING || job.status === JobStatus.QUEUED) {
      throw new ConflictException('Job is already processing');
    }
    if (job.status === JobStatus.COMPLETED) {
      throw new ConflictException('Job already completed. Create a new upload job to run again.');
    }
    if (!LAUNCHABLE_STATUSES.includes(job.status) && job.status !== JobStatus.CANCELLED) {
      throw new BadRequestException(`Cannot launch job in status ${job.status}`);
    }

    if (!job.validationReport) {
      throw new BadRequestException('Run validation before launch');
    }
    const report = job.validationReport as unknown as ValidationReport;
    if (!report.valid) {
      throw new BadRequestException(
        report.objectiveMessage ?? 'Validation failed - cannot launch',
      );
    }
    if (!job.storagePath) {
      throw new BadRequestException('No creatives uploaded');
    }

    const groupCount = await this.prisma.creativeGroup.count({ where: { uploadJobId: jobId } });
    if (groupCount === 0) {
      throw new BadRequestException(
        'No creative groups found. Re-run validation to persist creatives before launch.',
      );
    }

    try {
      const objectiveCheck = await this.metaObjectiveService.validateJob(user.orgId, user.id, {
        campaignId: job.campaignId,
        adSetId: job.adSetId,
        cta: job.cta,
        destinationUrl: job.destinationUrl,
      });
      if (!objectiveCheck.compatible) {
        throw new BadRequestException(
          objectiveCheck.message ?? 'Campaign objective is not compatible with website traffic ads',
        );
      }
    } catch (error) {
      if (error instanceof BadRequestException || error instanceof NotFoundException) {
        throw error;
      }
      const friendly = parseMetaApiError(error as Error);
      const message = friendly.fix
        ? `${friendly.title}: ${friendly.message} — ${friendly.fix}`
        : `${friendly.title}: ${friendly.message}`;
      this.logger.warn({ jobId, err: message }, 'Objective validation failed at launch');
      throw new BadRequestException(message);
    }

    const assetValidation = await this.metaAssetValidation.validateForLaunch(
      user.orgId,
      job.metaAccountId,
      user.id,
    );
    if (!assetValidation.valid) {
      await this.jobLog.log(jobId, assetValidation.message, {
        category: 'launch',
        level: 'ERROR',
        metadata: { code: assetValidation.code, checks: assetValidation.checks },
      });
      throw new BadRequestException({
        message: assetValidation.message,
        code: assetValidation.code,
        details: assetValidation,
      });
    }

    await this.prisma.uploadJob.update({
      where: { id: jobId },
      data: {
        publishStatus: dto.publishStatus as PublishStatus,
        status: JobStatus.QUEUED,
        startedAt: new Date(),
        completedAt: null,
        createdAds: 0,
        failedAds: 0,
        lastError: null,
        draftCheckpoint: {
          step: 'launching',
          launchedAt: new Date().toISOString(),
          publishStatus: dto.publishStatus,
        },
      },
    });

    await this.jobLog.log(jobId, 'Launch queued', {
      category: 'launch',
      metadata: { publishStatus: dto.publishStatus, creativeGroups: groupCount },
    });

    try {
      await this.queueOrchestrator.startJob(jobId);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error({ jobId, err: message }, 'Queue orchestration failed');
      await this.prisma.uploadJob.update({
        where: { id: jobId },
        data: {
          status: JobStatus.FAILED,
          lastError: message,
          draftCheckpoint: {
            step: 'launch_failed',
            failedAt: new Date().toISOString(),
            canResume: true,
          },
        },
      });
      await this.jobLog.log(jobId, `Launch failed: ${message}`, { category: 'launch', level: 'ERROR' });
      throw new ServiceUnavailableException(
        message.includes('Redis') || message.includes('Bull')
          ? 'Upload queue unavailable. Ensure Redis is running and retry.'
          : `Failed to start upload pipeline: ${message}`,
      );
    }

    this.logger.log(
      { jobId, durationMs: Date.now() - startedAt, creativeGroups: groupCount },
      'Launch succeeded',
    );

    return { jobId, status: JobStatus.QUEUED, creativeGroups: groupCount };
  }

  async saveDraftCheckpoint(
    jobId: string,
    user: AuthUser,
    checkpoint: Record<string, unknown>,
  ) {
    const job = await this.getJobForOrg(jobId, user.orgId, user.id);
    const merged = {
      ...(typeof job.draftCheckpoint === 'object' && job.draftCheckpoint !== null
        ? (job.draftCheckpoint as Record<string, unknown>)
        : {}),
      ...checkpoint,
      savedAt: new Date().toISOString(),
    };
    await this.prisma.uploadJob.update({
      where: { id: jobId },
      data: {
        draftCheckpoint: merged as object,
        wizardState: checkpoint.wizardState as object | undefined,
      },
    });
    return { jobId, checkpoint: merged };
  }

  private mergeObjectiveIntoReport(
    report: ValidationReport,
    objectiveCheck: { compatible: boolean; message?: string; details: string[] },
  ): ValidationReport {
    if (objectiveCheck.compatible) {
      return { ...report, objectiveCompatible: true };
    }

    return {
      ...report,
      valid: false,
      objectiveCompatible: false,
      objectiveMessage: objectiveCheck.message,
      issues: [
        ...report.issues,
        {
          creativeIndex: '*',
          code: 'OBJECTIVE_MISMATCH',
          message: objectiveCheck.message ?? 'Campaign objective mismatch',
        },
      ],
    };
  }

  private async persistCreativeGroups(
    jobId: string,
    organizationId: string,
    storagePath: string,
    report: { creatives: { index: string; valid: boolean }[] },
  ) {
    const groups = await this.validation.getGroupedCreativesFromStorage(storagePath);

    await this.prisma.creativeGroup.deleteMany({ where: { uploadJobId: jobId } });

    for (const group of groups) {
      const cg = await this.prisma.creativeGroup.create({
        data: { organizationId, uploadJobId: jobId, index: group.index },
      });

      for (const [folder, asset] of Object.entries(group.assets)) {
        if (!asset) continue;
        await this.prisma.asset.create({
          data: {
            organizationId,
            creativeGroupId: cg.id,
            type: this.validation.folderToAssetType(folder),
            filename: asset.filename,
            localPath: asset.path,
            storageKey: `${storagePath}/${asset.path}`,
          },
        });
      }
    }

    await this.prisma.uploadJob.update({
      where: { id: jobId },
      data: { totalCreatives: groups.length },
    });
  }

  private async getJobForOrg(jobId: string, organizationId: string, userId: string) {
    const job = await this.prisma.uploadJob.findFirst({ where: { id: jobId, organizationId, userId } });
    if (!job) throw new NotFoundException('Job not found');
    return job;
  }
}
