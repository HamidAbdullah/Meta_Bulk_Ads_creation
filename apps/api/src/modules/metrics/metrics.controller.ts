import { Controller, Get, Query } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { MetricsService } from './metrics.service';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { PERMISSIONS } from '@bulk-ads/shared';
import type { MetaInsightsDatePreset, MetaInsightsTimeRange } from '../meta/meta-api.service';

@ApiTags('Metrics')
@ApiBearerAuth()
@Controller('metrics')
export class MetricsController {
  constructor(private metricsService: MetricsService) {}

  @Get('dashboard')
  @RequirePermissions(PERMISSIONS.METRICS_READ)
  @ApiOperation({ summary: 'Dashboard metrics and charts' })
  dashboard(
    @CurrentUser() user: AuthUser,
    @Query('metaAccountId') metaAccountId?: string,
    @Query('datePreset') datePreset?: MetaInsightsDatePreset,
    @Query('since') since?: string,
    @Query('until') until?: string,
  ) {
    const timeRange: MetaInsightsTimeRange | undefined =
      since && until ? { since, until } : undefined;
    return this.metricsService.getDashboard(
      user,
      metaAccountId,
      datePreset ?? 'last_30d',
      timeRange,
    );
  }

  @Get('ad-insights')
  @RequirePermissions(PERMISSIONS.METRICS_READ)
  @ApiOperation({ summary: 'Meta Ads Insights' })
  adInsights(
    @CurrentUser() user: AuthUser,
    @Query('metaAccountId') metaAccountId?: string,
    @Query('datePreset') datePreset?: MetaInsightsDatePreset,
    @Query('since') since?: string,
    @Query('until') until?: string,
  ) {
    const timeRange: MetaInsightsTimeRange | undefined =
      since && until ? { since, until } : undefined;
    return this.metricsService.getAdInsights(user, metaAccountId, datePreset ?? 'last_7d', timeRange);
  }

  @Get('uploads')
  @RequirePermissions(PERMISSIONS.METRICS_READ)
  @ApiOperation({ summary: 'Upload pipeline metrics' })
  uploadMetrics(@CurrentUser() user: AuthUser, @Query('metaAccountId') metaAccountId?: string) {
    return this.metricsService.getUploadMetrics(user, metaAccountId);
  }
}
