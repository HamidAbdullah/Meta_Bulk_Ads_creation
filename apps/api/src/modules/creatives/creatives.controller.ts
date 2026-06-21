import { Controller, Get, Query, ParseIntPipe, DefaultValuePipe } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { type CreativePerformanceSegment } from '@bulk-ads/shared';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { PERMISSIONS } from '@bulk-ads/shared';
import { CreativesService } from './creatives.service';
import type { MetaInsightsDatePreset, MetaInsightsTimeRange } from '../meta/meta-api.service';

@ApiTags('creatives')
@ApiBearerAuth()
@Controller('creatives')
export class CreativesController {
  constructor(private creatives: CreativesService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.JOBS_READ)
  @ApiOperation({ summary: 'List creative groups with performance segments' })
  list(
    @CurrentUser() user: AuthUser,
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number,
    @Query('limit', new DefaultValuePipe(50), ParseIntPipe) limit: number,
    @Query('metaAccountId') metaAccountId?: string,
    @Query('segments') segmentsRaw?: string,
    @Query('datePreset') datePreset?: MetaInsightsDatePreset,
    @Query('since') since?: string,
    @Query('until') until?: string,
  ) {
    const segments = segmentsRaw
      ? (segmentsRaw.split(',').filter(Boolean) as CreativePerformanceSegment[])
      : undefined;
    const timeRange: MetaInsightsTimeRange | undefined =
      since && until ? { since, until } : undefined;

    return this.creatives.list(
      user,
      page,
      limit,
      metaAccountId,
      segments,
      datePreset ?? 'last_7d',
      timeRange,
    );
  }
}
