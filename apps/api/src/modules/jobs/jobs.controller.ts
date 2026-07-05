import { Controller, Get, Post, Param, Query, Body, ParseIntPipe, DefaultValuePipe } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { JobStatus } from '@prisma/client';
import { JobsService } from './jobs.service';
import { MetaPipelineMonitoringService, MetaPipelineMonitoringSnapshot } from '../queue/meta-pipeline-monitoring.service';
import { CreateJobDto } from './dto/create-job.dto';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { PERMISSIONS } from '@bulk-ads/shared';

@ApiTags('Jobs')
@ApiBearerAuth()
@Controller('jobs')
export class JobsController {
  constructor(
    private jobsService: JobsService,
    private metaMonitoring: MetaPipelineMonitoringService,
  ) {}

  @Get('monitoring/meta-pipeline')
  @RequirePermissions(PERMISSIONS.JOBS_READ)
  @ApiOperation({ summary: 'Meta API rate limit, queue depth, and worker concurrency metrics' })
  metaPipelineMonitoring(
    @CurrentUser() user: AuthUser,
    @Query('metaAccountId') metaAccountId?: string,
  ): Promise<MetaPipelineMonitoringSnapshot> {
    return this.metaMonitoring.getSnapshot(user.orgId, metaAccountId);
  }

  @Post()
  @RequirePermissions(PERMISSIONS.JOBS_WRITE)
  @ApiOperation({ summary: 'Create upload job draft' })
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateJobDto) {
    return this.jobsService.create(user, dto);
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
    return this.jobsService.findAll(user, { status, page, limit, metaAccountId, search });
  }

  @Get('drafts/list')
  @RequirePermissions(PERMISSIONS.JOBS_READ)
  @ApiOperation({ summary: 'List resumable draft/failed jobs' })
  listDrafts(@CurrentUser() user: AuthUser, @Query('metaAccountId') metaAccountId?: string) {
    return this.jobsService.listDrafts(user, metaAccountId);
  }

  @Get(':id')
  @RequirePermissions(PERMISSIONS.JOBS_READ)
  findOne(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.jobsService.findOne(id, user);
  }

  @Post(':id/cancel')
  @RequirePermissions(PERMISSIONS.JOBS_CANCEL)
  cancel(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.jobsService.cancel(id, user);
  }

  @Post(':id/retry')
  @RequirePermissions(PERMISSIONS.JOBS_RETRY)
  retry(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.jobsService.retry(id, user);
  }

  @Post(':id/resume')
  @RequirePermissions(PERMISSIONS.JOBS_WRITE)
  @ApiOperation({ summary: 'Resume upload from last checkpoint (idempotent)' })
  resume(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.jobsService.resume(id, user);
  }

  @Get(':id/logs')
  @RequirePermissions(PERMISSIONS.LOGS_READ)
  logs(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.jobsService.getLogs(id, user);
  }
}
