import { Controller, Get, Query } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { AuditService } from '../audit/audit.service';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { PLATFORM_PERMISSIONS } from '@bulk-ads/shared';

@ApiTags('Admin')
@ApiBearerAuth()
@Controller('admin')
export class AdminController {
  constructor(private audit: AuditService) {}

  @Get('audit-logs')
  @RequirePermissions(PLATFORM_PERMISSIONS.LOGS_READ)
  @ApiOperation({ summary: 'View audit logs' })
  auditLogs(@Query('page') page?: number, @Query('limit') limit?: number) {
    return this.audit.findAll({ page, limit });
  }
}
