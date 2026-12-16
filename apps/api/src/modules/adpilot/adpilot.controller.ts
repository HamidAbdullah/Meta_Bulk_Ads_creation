import { Body, Controller, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import { RequireFeature } from '../../common/decorators/require-feature.decorator';
import { FeatureGuard } from '../../common/guards/feature.guard';
import type { MetaInsightsDatePreset, MetaInsightsTimeRange } from '../meta/meta-api.service';
import { AdpilotHomeService } from './adpilot-home.service';
import { AdpilotRecommendationsService } from './adpilot-recommendations.service';
import { AdpilotSettingsService } from './adpilot-settings.service';
import { AdpilotPulseService } from './adpilot-pulse.service';
import { AdpilotAudiencesService } from './adpilot-audiences.service';
import { AdpilotCreativesService } from './adpilot-creatives.service';

function resolveTimeRange(since?: string, until?: string): MetaInsightsTimeRange | undefined {
  return since && until ? { since, until } : undefined;
}

@ApiTags('adpilot')
@ApiBearerAuth()
@UseGuards(FeatureGuard)
@Controller('adpilot')
export class AdpilotController {
  constructor(
    private home: AdpilotHomeService,
    private recommendations: AdpilotRecommendationsService,
    private settings: AdpilotSettingsService,
    private pulse: AdpilotPulseService,
    private audiences: AdpilotAudiencesService,
    private creatives: AdpilotCreativesService,
  ) {}

  @Get('home')
  @RequireFeature('adpilotHomeLite')
  getHome(
    @CurrentUser() user: AuthUser,
    @Query('metaAccountId') metaAccountId?: string,
    @Query('datePreset') datePreset?: MetaInsightsDatePreset,
    @Query('since') since?: string,
    @Query('until') until?: string,
  ) {
    return this.home.getHome(
      user,
      metaAccountId,
      datePreset ?? 'last_7d',
      resolveTimeRange(since, until),
    );
  }

  @Get('recommendations')
  @RequireFeature('recommendations')
  listRecommendations(
    @CurrentUser() user: AuthUser,
    @Query('status') status?: 'pending' | 'history',
    @Query('type') type?: string,
    @Query('metaAccountId') metaAccountId?: string,
  ) {
    return this.recommendations.list(user, { status, type, metaAccountId });
  }

  @Post('recommendations/:id/approve')
  @RequireFeature('recommendations')
  approve(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.recommendations.approve(user, id);
  }

  @Post('recommendations/:id/dismiss')
  @RequireFeature('recommendations')
  dismiss(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.recommendations.dismiss(user, id);
  }

  @Post('recommendations/:id/rollback')
  @RequireFeature('recommendations')
  rollback(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.recommendations.rollback(user, id);
  }

  @Get('auto-apply')
  @RequireFeature('automation')
  listAutoApply(@CurrentUser() user: AuthUser) {
    return this.recommendations.listAutoApply(user);
  }

  @Patch('auto-apply')
  @RequireFeature('automation')
  setAutoApply(
    @CurrentUser() user: AuthUser,
    @Body()
    body: { campaignMetaId?: string | null; recommendationType: string; enabled: boolean },
  ) {
    return this.recommendations.setAutoApply(user, body);
  }

  @Get('economics')
  getEconomics(@CurrentUser() user: AuthUser) {
    return this.settings.getEconomics(user);
  }

  @Patch('economics')
  updateEconomics(
    @CurrentUser() user: AuthUser,
    @Body()
    body: {
      marginPercent?: number | null;
      cogsMode?: string | null;
      breakevenRoas?: number | null;
      targetCpa?: number | null;
      currency?: string;
      spendCapDaily?: number | null;
    },
  ) {
    return this.settings.updateEconomics(user, body);
  }

  @Get('integrations')
  getIntegrations(@CurrentUser() user: AuthUser) {
    return this.settings.getIntegrations(user);
  }

  @Post('integrations/shopify/connect')
  @RequireFeature('shopify')
  connectShopify(
    @CurrentUser() user: AuthUser,
    @Body() body: { shopDomain: string },
  ) {
    return this.settings.connectShopify(user, body);
  }

  @Post('integrations/shopify/disconnect')
  @RequireFeature('shopify')
  disconnectShopify(@CurrentUser() user: AuthUser) {
    return this.settings.disconnectShopify(user);
  }

  @Get('tracking-health')
  trackingHealth(@CurrentUser() user: AuthUser, @Query('metaAccountId') metaAccountId?: string) {
    return this.settings.getTrackingHealth(user, metaAccountId);
  }

  @Get('pulse')
  @RequireFeature('adpilot')
  getPulse(@CurrentUser() user: AuthUser, @Query('metaAccountId') metaAccountId?: string) {
    return this.pulse.getFeed(user, metaAccountId);
  }

  @Get('watchdog')
  @RequireFeature('adpilot')
  getWatchdog(@CurrentUser() user: AuthUser, @Query('metaAccountId') metaAccountId?: string) {
    return this.pulse.getWatchdog(user, metaAccountId);
  }

  @Get('audiences')
  @RequireFeature('audienceInsights')
  getAudiences(
    @CurrentUser() user: AuthUser,
    @Query('metaAccountId') metaAccountId?: string,
    @Query('datePreset') datePreset?: MetaInsightsDatePreset,
    @Query('since') since?: string,
    @Query('until') until?: string,
  ) {
    return this.audiences.getAudiences(
      user,
      metaAccountId,
      datePreset ?? 'last_7d',
      resolveTimeRange(since, until),
    );
  }

  @Get('creatives')
  @RequireFeature('creativeAnalysis')
  getCreatives(
    @CurrentUser() user: AuthUser,
    @Query('metaAccountId') metaAccountId?: string,
    @Query('datePreset') datePreset?: MetaInsightsDatePreset,
    @Query('since') since?: string,
    @Query('until') until?: string,
  ) {
    return this.creatives.getCreatives(
      user,
      metaAccountId,
      datePreset ?? 'last_7d',
      resolveTimeRange(since, until),
    );
  }

  @Post('creatives/competitors')
  @RequireFeature('creativeAnalysis')
  addCompetitor(
    @CurrentUser() user: AuthUser,
    @Body() body: { pageId: string; pageName: string; pageUrl?: string },
  ) {
    return this.creatives.addCompetitor(user, body);
  }

  @Post('creatives/competitors/:id/remove')
  @RequireFeature('creativeAnalysis')
  removeCompetitor(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.creatives.removeCompetitor(user, id);
  }

  @Post('instant-audit')
  runInstantAudit(
    @CurrentUser() user: AuthUser,
    @Body() body: { metaAccountId?: string },
  ) {
    return this.settings.runInstantAudit(user, body.metaAccountId);
  }
}
