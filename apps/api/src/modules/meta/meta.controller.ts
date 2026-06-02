import { Body, Controller, Get, Post, Query, Param } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { MetaService } from './meta.service';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { PERMISSIONS } from '@bulk-ads/shared';
import { Public } from '../../common/decorators/public.decorator';
import { ConnectTokenDto } from './dto/connect-token.dto';

@ApiTags('Meta')
@ApiBearerAuth()
@Controller('meta')
export class MetaController {
  constructor(private metaService: MetaService) {}

  @Get('status')
  @RequirePermissions(PERMISSIONS.META_CONNECT)
  @ApiOperation({ summary: 'Meta connection mode (mock vs real)' })
  status() {
    return this.metaService.getConnectionMode();
  }

  @Post('connect-token')
  @RequirePermissions(PERMISSIONS.META_CONNECT)
  @ApiOperation({ summary: 'Connect Meta using a User access token (testing)' })
  connectToken(@CurrentUser() user: AuthUser, @Body() dto: ConnectTokenDto) {
    return this.metaService.connectWithAccessToken(user.id, dto);
  }

  @Get('connect-url')
  @RequirePermissions(PERMISSIONS.META_CONNECT)
  @ApiOperation({ summary: 'Get Meta OAuth connect URL' })
  getConnectUrl(@CurrentUser() user: AuthUser) {
    return this.metaService.getConnectUrl(user.id);
  }

  @Public()
  @Get('callback')
  @ApiOperation({ summary: 'Meta OAuth callback' })
  async callback(@Query('code') code: string, @Query('state') state: string) {
    const { userId } = await this.metaService.resolveOAuthState(state);
    const accounts = await this.metaService.handleOAuthCallback(code, state, userId);
    const webUrl = process.env.WEB_URL ?? 'http://localhost:3000';
    return { redirect: `${webUrl}/connect-meta?success=1&accounts=${accounts.length}` };
  }

  @Get('accounts')
  @RequirePermissions(PERMISSIONS.META_CONNECT)
  listAccounts(@CurrentUser() user: AuthUser) {
    return this.metaService.listAccounts(user.id);
  }

  @Post('accounts/:accountId/sync-campaigns')
  @RequirePermissions(PERMISSIONS.META_CONNECT)
  syncCampaigns(@CurrentUser() user: AuthUser, @Param('accountId') accountId: string) {
    return this.metaService.syncCampaigns(user.id, accountId);
  }

  @Get('accounts/:accountId/campaigns')
  @RequirePermissions(PERMISSIONS.META_CONNECT)
  listCampaigns(@CurrentUser() user: AuthUser, @Param('accountId') accountId: string) {
    return this.metaService.listCampaigns(user.id, accountId);
  }

  @Get('campaigns/:campaignId/ad-sets')
  @RequirePermissions(PERMISSIONS.META_CONNECT)
  listAdSets(@CurrentUser() user: AuthUser, @Param('campaignId') campaignId: string) {
    return this.metaService.listAdSets(user.id, campaignId);
  }

  @Post('accounts/:accountId/sync-ad-sets/:campaignId')
  @RequirePermissions(PERMISSIONS.META_CONNECT)
  syncAdSets(@CurrentUser() user: AuthUser, @Param('campaignId') campaignId: string) {
    return this.metaService.syncAdSets(user.id, campaignId);
  }
}
