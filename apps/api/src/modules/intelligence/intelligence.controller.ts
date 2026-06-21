import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import type { MetaInsightsDatePreset, MetaInsightsTimeRange } from '../meta/meta-api.service';
import { IntelligenceService } from './intelligence.service';

function resolveTimeRange(since?: string, until?: string): MetaInsightsTimeRange | undefined {
  return since && until ? { since, until } : undefined;
}

@ApiTags('intelligence')
@ApiBearerAuth()
@Controller('intelligence')
export class IntelligenceController {
  constructor(private intelligence: IntelligenceService) {}

  @Get('briefing')
  briefing(
    @CurrentUser() user: AuthUser,
    @Query('metaAccountId') metaAccountId?: string,
    @Query('datePreset') datePreset?: MetaInsightsDatePreset,
    @Query('since') since?: string,
    @Query('until') until?: string,
  ) {
    return this.intelligence.getBriefing(
      user,
      metaAccountId,
      datePreset ?? 'last_7d',
      resolveTimeRange(since, until),
    );
  }

  @Get('growth')
  growth(
    @CurrentUser() user: AuthUser,
    @Query('metaAccountId') metaAccountId?: string,
    @Query('datePreset') datePreset?: MetaInsightsDatePreset,
    @Query('since') since?: string,
    @Query('until') until?: string,
  ) {
    return this.intelligence.getGrowthHub(
      user,
      metaAccountId,
      datePreset ?? 'last_7d',
      resolveTimeRange(since, until),
    );
  }

  @Get('audience')
  audience(
    @CurrentUser() user: AuthUser,
    @Query('metaAccountId') metaAccountId?: string,
    @Query('datePreset') datePreset?: MetaInsightsDatePreset,
    @Query('since') since?: string,
    @Query('until') until?: string,
  ) {
    return this.intelligence.getAudienceIntelligence(
      user,
      metaAccountId,
      datePreset ?? 'last_7d',
      resolveTimeRange(since, until),
    );
  }

  @Get('creatives')
  creatives(
    @CurrentUser() user: AuthUser,
    @Query('metaAccountId') metaAccountId?: string,
    @Query('datePreset') datePreset?: MetaInsightsDatePreset,
    @Query('since') since?: string,
    @Query('until') until?: string,
  ) {
    return this.intelligence.getCreativeIntelligence(
      user,
      metaAccountId,
      datePreset ?? 'last_7d',
      resolveTimeRange(since, until),
    );
  }
}
