import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import type { MetaInsightsDatePreset } from '../meta/meta-api.service';
import { IntelligenceService } from './intelligence.service';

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
  ) {
    return this.intelligence.getBriefing(user, metaAccountId, datePreset ?? 'last_7d');
  }

  @Get('growth')
  growth(
    @CurrentUser() user: AuthUser,
    @Query('metaAccountId') metaAccountId?: string,
    @Query('datePreset') datePreset?: MetaInsightsDatePreset,
  ) {
    return this.intelligence.getGrowthHub(user, metaAccountId, datePreset ?? 'last_7d');
  }

  @Get('audience')
  audience(
    @CurrentUser() user: AuthUser,
    @Query('metaAccountId') metaAccountId?: string,
    @Query('datePreset') datePreset?: MetaInsightsDatePreset,
  ) {
    return this.intelligence.getAudienceIntelligence(user, metaAccountId, datePreset ?? 'last_7d');
  }

  @Get('creatives')
  creatives(
    @CurrentUser() user: AuthUser,
    @Query('metaAccountId') metaAccountId?: string,
    @Query('datePreset') datePreset?: MetaInsightsDatePreset,
  ) {
    return this.intelligence.getCreativeIntelligence(user, metaAccountId, datePreset ?? 'last_7d');
  }
}
