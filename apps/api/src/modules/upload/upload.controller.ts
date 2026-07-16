import {
  BadRequestException,
  Controller,
  Post,
  Patch,
  Param,
  Body,
  Req,
  UseInterceptors,
  UploadedFiles,
} from '@nestjs/common';
import { Request } from 'express';
import { FilesInterceptor } from '@nestjs/platform-express';
import { ApiTags, ApiBearerAuth, ApiConsumes, ApiOperation } from '@nestjs/swagger';
import { UPLOAD_LIMITS } from '@bulk-ads/shared';
import { UploadService } from './upload.service';
import { createCreativeUploadMulterOptions } from './multer-disk.config';
import { LaunchJobDto } from './dto/launch-job.dto';
import { SaveDraftCheckpointDto } from './dto/save-draft-checkpoint.dto';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { PERMISSIONS } from '@bulk-ads/shared';

@ApiTags('Upload')
@ApiBearerAuth()
@Controller('upload')
export class UploadController {
  constructor(private uploadService: UploadService) {}

  @Post('jobs/:jobId/validate')
  @RequirePermissions(PERMISSIONS.JOBS_WRITE)
  @ApiConsumes('multipart/form-data')
  @ApiOperation({
    summary: 'Stream creative folder to disk and validate',
    description:
      'Files are streamed to disk (not held in RAM). Images up to 100 MB × 50k; videos up to 2 GB × 10k.',
  })
  @UseInterceptors(
    FilesInterceptor('files', UPLOAD_LIMITS.ABSOLUTE_MAX_FILES, createCreativeUploadMulterOptions()),
  )
  validate(
    @CurrentUser() user: AuthUser,
    @Param('jobId') jobId: string,
    @UploadedFiles() files: Express.Multer.File[],
    @Req() req: Request,
  ) {
    if (!files?.length) throw new BadRequestException('No files uploaded');

    const raw = req.body?.relativePaths;
    const relativePaths = Array.isArray(raw) ? raw.map(String) : raw ? [String(raw)] : undefined;

    return this.uploadService.validateUpload(jobId, user, files, relativePaths);
  }

  @Post('jobs/:jobId/launch')
  @RequirePermissions(PERMISSIONS.JOBS_WRITE)
  @ApiOperation({ summary: 'Launch bulk upload after validation' })
  launch(
    @CurrentUser() user: AuthUser,
    @Param('jobId') jobId: string,
    @Body() dto: LaunchJobDto,
  ) {
    return this.uploadService.launch(jobId, user, dto);
  }

  @Patch('jobs/:jobId/checkpoint')
  @RequirePermissions(PERMISSIONS.JOBS_WRITE)
  @ApiOperation({ summary: 'Save draft checkpoint for resume/recovery' })
  saveCheckpoint(
    @CurrentUser() user: AuthUser,
    @Param('jobId') jobId: string,
    @Body() dto: SaveDraftCheckpointDto,
  ) {
    return this.uploadService.saveDraftCheckpoint(jobId, user, dto.checkpoint);
  }
}
