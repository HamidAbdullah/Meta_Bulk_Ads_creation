import { Controller, Get, Post, Param, Query, Body, ParseIntPipe, DefaultValuePipe } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { JobStatus } from '@prisma/client';
import { JobsService } from './jobs.service';
import { CreateJobDto } from './dto/create-job.dto';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { PERMISSIONS } from '@bulk-ads/shared';

@ApiTags('Jobs')
@ApiBearerAuth()
@Controller('jobs')
export class JobsController {
  constructor(private jobsService: JobsService) {}

  @Post()
  @RequirePermissions(PERMISSIONS.JOBS_WRITE)
  @ApiOperation({ summary: 'Create upload job draft' })
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateJobDto) {
    return this.jobsService.create(user.id, dto);
  }

  @Get()
  @RequirePermissions(PERMISSIONS.JOBS_READ)
  findAll(
    @CurrentUser() user: AuthUser,
    @Query('status') status?: JobStatus,
    @Query('metaAccountId') metaAccountId?: string,
    @Query('search') search?: string,
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page?: number,
    @Query('limit', new DefaultValuePipe(20), ParseIntPipe) limit?: number,
  ) {
    return this.jobsService.findAll(user.id, user.roleName, { status, page, limit, metaAccountId, search });
  }

  @Get(':id')
  @RequirePermissions(PERMISSIONS.JOBS_READ)
  findOne(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.jobsService.findOne(id, user.id, user.roleName);
  }

  @Post(':id/cancel')
  @RequirePermissions(PERMISSIONS.JOBS_CANCEL)
  cancel(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.jobsService.cancel(id, user.id, user.roleName);
  }

  @Post(':id/retry')
  @RequirePermissions(PERMISSIONS.JOBS_RETRY)
  retry(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.jobsService.retry(id, user.id, user.roleName);
  }

  @Get(':id/logs')
  @RequirePermissions(PERMISSIONS.LOGS_READ)
  logs(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.jobsService.getLogs(id, user.id, user.roleName);
  }
}
