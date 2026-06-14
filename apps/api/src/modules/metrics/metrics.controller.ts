import { Controller, Get, Query } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { MetricsService } from './metrics.service';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { PERMISSIONS } from '@bulk-ads/shared';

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
  ) {
    return this.metricsService.getDashboard(user, metaAccountId);
  }

  @Get('ad-insights')
  @RequirePermissions(PERMISSIONS.METRICS_READ)
  @ApiOperation({
    summary: 'Meta Ads Insights (impressions, clicks, spend, reach)',
    description:
      'Calls GET /act_{ad-account-id}/insights via Marketing API. Requires ads_read or ads_management on the user token.',
  })
  adInsights(
    @CurrentUser() user: AuthUser,
    @Query('metaAccountId') metaAccountId?: string,
    @Query('datePreset') datePreset?: 'last_7d' | 'last_14d' | 'last_30d',
  ) {
    return this.metricsService.getAdInsights(user, metaAccountId, datePreset ?? 'last_7d');
  }
}
