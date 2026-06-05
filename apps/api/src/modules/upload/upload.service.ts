import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { JobStatus } from '@prisma/client';
import type { ValidationReport } from '@bulk-ads/shared';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import { ValidationService } from '../validation/validation.service';
import { QueueOrchestratorService } from '../queue/queue-orchestrator.service';
import { MetaObjectiveService } from '../meta/meta-objective.service';
import { LaunchJobDto } from './dto/launch-job.dto';

@Injectable()
export class UploadService {
  constructor(
    private prisma: PrismaService,
    private storage: StorageService,
    private validation: ValidationService,
    private queueOrchestrator: QueueOrchestratorService,
    private metaObjectiveService: MetaObjectiveService,
  ) {}

  async validateUpload(
    jobId: string,
    user: AuthUser,
    files: Express.Multer.File[],
    relativePaths?: string[],
  ) {
    const job = await this.getJobForOrg(jobId, user.orgId);
    await this.prisma.uploadJob.update({
      where: { id: jobId },
      data: { status: JobStatus.VALIDATING },
    });

    const report = await this.validation.validateFromUpload(files, relativePaths);
    const objectiveCheck = await this.metaObjectiveService.validateJob(user.orgId, {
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
      },
    });

    if (mergedReport.valid) {
      await this.persistCreativeGroups(jobId, user.orgId, storagePath, mergedReport);
    }

    return { jobId, report: mergedReport, storagePath };
  }

  async launch(jobId: string, user: AuthUser, dto: LaunchJobDto) {
    const job = await this.getJobForOrg(jobId, user.orgId);
    if (!job.validationReport) {
      throw new BadRequestException('Run validation before launch');
    }
    const report = job.validationReport as unknown as ValidationReport;
    if (!report.valid) {
      throw new BadRequestException(
        report.objectiveMessage ?? 'Validation failed - cannot launch',
      );
    }

    const objectiveCheck = await this.metaObjectiveService.validateJob(user.orgId, {
      campaignId: job.campaignId,
      adSetId: job.adSetId,
      cta: job.cta,
      destinationUrl: job.destinationUrl,
    });
    if (!objectiveCheck.compatible) {
      throw new BadRequestException(objectiveCheck.message ?? 'Campaign objective is not compatible with website traffic ads');
    }
    if (!job.storagePath) {
      throw new BadRequestException('No creatives uploaded');
    }

    await this.prisma.uploadJob.update({
      where: { id: jobId },
      data: {
        publishStatus: dto.publishStatus,
        status: JobStatus.QUEUED,
        startedAt: new Date(),
      },
    });

    await this.queueOrchestrator.startJob(jobId);
    return { jobId, status: JobStatus.QUEUED };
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
          },
        });
      }
    }

    await this.prisma.uploadJob.update({
      where: { id: jobId },
      data: { totalCreatives: groups.length },
    });
  }

  private async getJobForOrg(jobId: string, organizationId: string) {
    const job = await this.prisma.uploadJob.findFirst({ where: { id: jobId, organizationId } });
    if (!job) throw new NotFoundException('Job not found');
    return job;
  }
}
