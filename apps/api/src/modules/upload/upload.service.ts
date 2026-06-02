import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { JobStatus } from '@prisma/client';
import { groupCreativesByIndex } from '@bulk-ads/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import { ValidationService } from '../validation/validation.service';
import { QueueOrchestratorService } from '../queue/queue-orchestrator.service';
import { LaunchJobDto } from './dto/launch-job.dto';

@Injectable()
export class UploadService {
  constructor(
    private prisma: PrismaService,
    private storage: StorageService,
    private validation: ValidationService,
    private queueOrchestrator: QueueOrchestratorService,
  ) {}

  async validateUpload(jobId: string, userId: string, files: Express.Multer.File[]) {
    const job = await this.getJobForUser(jobId, userId);
    await this.prisma.uploadJob.update({
      where: { id: jobId },
      data: { status: JobStatus.VALIDATING },
    });

    const report = await this.validation.validateFromUpload(files);
    const storagePath = await this.storage.saveJobFolder(jobId, files);

    await this.prisma.uploadJob.update({
      where: { id: jobId },
      data: {
        validationReport: report as object,
        storagePath,
        status: report.valid ? JobStatus.PENDING : JobStatus.VALIDATION_FAILED,
      },
    });

    if (report.valid) {
      await this.persistCreativeGroups(jobId, storagePath, report);
    }

    return { jobId, report, storagePath };
  }

  async launch(jobId: string, userId: string, dto: LaunchJobDto) {
    const job = await this.getJobForUser(jobId, userId);
    if (!job.validationReport) {
      throw new BadRequestException('Run validation before launch');
    }
    const report = job.validationReport as { valid?: boolean };
    if (!report.valid) {
      throw new BadRequestException('Validation failed - cannot launch');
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

  private async persistCreativeGroups(
    jobId: string,
    storagePath: string,
    report: { creatives: { index: string; valid: boolean }[] },
  ) {
    const folderFiles: Record<string, string[]> = {};
    // Re-scan from storage for grouping
    const groups = groupCreativesByIndex(
      await this.scanFromJob(jobId, storagePath),
    );

    await this.prisma.creativeGroup.deleteMany({ where: { uploadJobId: jobId } });

    for (const group of groups) {
      const cg = await this.prisma.creativeGroup.create({
        data: { uploadJobId: jobId, index: group.index },
      });

      for (const [folder, asset] of Object.entries(group.assets)) {
        if (!asset) continue;
        await this.prisma.asset.create({
          data: {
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

  private async scanFromJob(jobId: string, storagePath: string) {
    const { promises: fs } = await import('fs');
    const path = await import('path');
    const { REQUIRED_FOLDERS } = await import('@bulk-ads/shared');
    const result: Record<string, string[]> = {};
    for (const folder of REQUIRED_FOLDERS) {
      result[folder] = [];
      try {
        const entries = await fs.readdir(path.join(storagePath, folder));
        result[folder] = entries;
      } catch {
        result[folder] = [];
      }
    }
    return result;
  }

  private async getJobForUser(jobId: string, userId: string) {
    const job = await this.prisma.uploadJob.findFirst({ where: { id: jobId, userId } });
    if (!job) throw new NotFoundException('Job not found');
    return job;
  }
}
