import {
  Controller,
  Post,
  Param,
  Body,
  UseInterceptors,
  UploadedFiles,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { ApiTags, ApiBearerAuth, ApiConsumes, ApiOperation } from '@nestjs/swagger';
import { UploadService } from './upload.service';
import { LaunchJobDto } from './dto/launch-job.dto';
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
  @ApiOperation({ summary: 'Upload folder and validate creatives' })
  @UseInterceptors(FilesInterceptor('files', 50000))
  validate(
    @CurrentUser() user: AuthUser,
    @Param('jobId') jobId: string,
    @UploadedFiles() files: Express.Multer.File[],
  ) {
    if (!files?.length) throw new Error('No files uploaded');
    return this.uploadService.validateUpload(jobId, user.id, files);
  }

  @Post('jobs/:jobId/launch')
  @RequirePermissions(PERMISSIONS.JOBS_WRITE)
  @ApiOperation({ summary: 'Launch bulk upload after validation' })
  launch(
    @CurrentUser() user: AuthUser,
    @Param('jobId') jobId: string,
    @Body() dto: LaunchJobDto,
  ) {
    return this.uploadService.launch(jobId, user.id, dto);
  }
}
