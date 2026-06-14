import { Body, Controller, Delete, Get, Post, Query, Param } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { MetaService } from './meta.service';
import { MetaObjectiveService } from './meta-objective.service';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { PERMISSIONS } from '@bulk-ads/shared';
import { ConnectTokenDto } from './dto/connect-token.dto';
import { UpsertMetaAppSettingsDto } from './dto/meta-app-settings.dto';
import { MetaAppCredentialsService } from './meta-app-credentials.service';
import { SelectAccountDto } from './dto/select-account.dto';
import { ObjectiveCompatibilityQueryDto } from './dto/objective-compatibility-query.dto';
import { MetaAdAccountDiagnosticService } from './meta-ad-account-diagnostic.service';

@ApiTags('Meta')
@ApiBearerAuth()
@Controller('meta')
export class MetaController {
  constructor(
    private metaService: MetaService,
    private metaObjectiveService: MetaObjectiveService,
    private metaAppCredentials: MetaAppCredentialsService,
    private metaDiagnostic: MetaAdAccountDiagnosticService,
  ) {}

  @Get('app-settings')
  @RequirePermissions(PERMISSIONS.META_CONNECT)
  @ApiOperation({ summary: 'Meta App ID / secret configuration for this user' })
  getAppSettings(@CurrentUser() user: AuthUser) {
    return this.metaAppCredentials.getSettings(user.id);
  }

  @Post('app-settings')
  @RequirePermissions(PERMISSIONS.META_CONNECT)
  @ApiOperation({ summary: 'Save Meta App ID and App Secret (encrypted) for this user' })
  saveAppSettings(@CurrentUser() user: AuthUser, @Body() dto: UpsertMetaAppSettingsDto) {
    return this.metaAppCredentials.upsert(user.id, dto);
  }

  @Get('status')
  @RequirePermissions(PERMISSIONS.META_CONNECT)
  @ApiOperation({ summary: 'Meta connection mode and Instagram readiness' })
  async status(@CurrentUser() user: AuthUser) {
    const mode = this.metaService.getConnectionMode();
    let accounts: Awaited<ReturnType<MetaService['listAccounts']>> = [];
    let metaListError: string | undefined;
    try {
      accounts = await this.metaService.listAccounts(user.orgId, user.id);
    } catch (err) {
      metaListError = (err as Error).message;
    }
    const connection = await this.metaService.getConnectionOverview(user.orgId);
    const selected = accounts.find((a) => a.isSelected) ?? accounts[0];
    let accessToken: string | undefined;
    if (mode.systemTokenMode) {
      accessToken = this.metaService.getSystemAccessToken();
    } else if (selected) {
      try {
        accessToken = await this.metaService.getAccessToken(selected.id);
      } catch {
        accessToken = undefined;
      }
    }
    let instagram: Awaited<ReturnType<MetaService['getInstagramStatus']>>;
    try {
      instagram = await this.metaService.getInstagramStatus(accessToken, user.orgId);
    } catch (err) {
      instagram = {
        pageId: null,
        instagramUserId: null,
        source: 'page' as const,
        ready: false,
        message: (err as Error).message,
      };
    }
    return {
      ...mode,
      instagram,
      accountsConnected: accounts.length,
      connection,
      needsReconnect: connection.facebook?.needsReconnect ?? false,
      ...(metaListError && { metaListError }),
    };
  }

  @Get('objective-compatibility')
  @RequirePermissions(PERMISSIONS.META_CONNECT)
  @ApiOperation({ summary: 'Validate campaign/ad set vs website traffic creative' })
  objectiveCompatibility(@CurrentUser() user: AuthUser, @Query() query: ObjectiveCompatibilityQueryDto) {
    return this.metaObjectiveService.validateCompatibility(
      user.orgId,
      query.campaignId,
      query.adSetId,
      query.cta,
      query.destinationUrl,
    );
  }

  @Post('connect-token')
  @RequirePermissions(PERMISSIONS.META_CONNECT)
  @ApiOperation({ summary: 'Connect Meta using a manual User access token' })
  connectToken(@CurrentUser() user: AuthUser, @Body() dto: ConnectTokenDto) {
    return this.metaService.connectWithAccessToken(user.orgId, user.id, dto);
  }

  @Get('facebook-accounts')
  @RequirePermissions(PERMISSIONS.META_CONNECT)
  @ApiOperation({ summary: 'All Facebook/Meta token connections for this user' })
  listFacebookAccounts(@CurrentUser() user: AuthUser) {
    return this.metaService.listFacebookAccounts(user.orgId);
  }

  @Post('facebook-accounts/:id/activate')
  @RequirePermissions(PERMISSIONS.META_CONNECT)
  @ApiOperation({ summary: 'Switch active Facebook connection (ad accounts / pages use this token)' })
  activateFacebookAccount(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.metaService.activateFacebookAccount(user.orgId, id);
  }

  @Delete('facebook-accounts/:id')
  @RequirePermissions(PERMISSIONS.META_CONNECT)
  @ApiOperation({ summary: 'Disconnect a Facebook account and revoke stored tokens' })
  disconnectFacebookAccount(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.metaService.disconnectFacebookAccount(user.orgId, id);
  }

  @Get('businesses')
  @RequirePermissions(PERMISSIONS.META_CONNECT)
  @ApiOperation({ summary: 'Synced Meta Business Managers' })
  businesses(@CurrentUser() user: AuthUser) {
    return this.metaService.listBusinesses(user.orgId);
  }

  @Get('connection')
  @RequirePermissions(PERMISSIONS.META_CONNECT)
  @ApiOperation({ summary: 'Facebook connection overview' })
  connection(@CurrentUser() user: AuthUser) {
    return this.metaService.getConnectionOverview(user.orgId);
  }

  @Get('pages')
  @RequirePermissions(PERMISSIONS.META_CONNECT)
  @ApiOperation({ summary: 'Connected Facebook Pages' })
  pages(@CurrentUser() user: AuthUser) {
    return this.metaService.listPages(user.orgId);
  }

  @Get('instagram')
  @RequirePermissions(PERMISSIONS.META_CONNECT)
  @ApiOperation({ summary: 'Connected Instagram Business accounts' })
  instagram(@CurrentUser() user: AuthUser) {
    return this.metaService.listInstagram(user.orgId);
  }

  @Post('select-account')
  @RequirePermissions(PERMISSIONS.META_CONNECT)
  @ApiOperation({ summary: 'Select active Meta ad account (and optional Page)' })
  selectAccount(@CurrentUser() user: AuthUser, @Body() dto: SelectAccountDto) {
    return this.metaService.selectAccount(user.orgId, dto.metaAccountId, dto.pageId);
  }

  @Post('sync-assets')
  @RequirePermissions(PERMISSIONS.META_CONNECT)
  @ApiOperation({ summary: 'Refresh ad accounts, pages, and Instagram from Meta' })
  syncAssets(@CurrentUser() user: AuthUser) {
    return this.metaService.resyncAssets(user.orgId, user.id);
  }

  @Get('accounts')
  @RequirePermissions(PERMISSIONS.META_CONNECT)
  listAccounts(@CurrentUser() user: AuthUser) {
    return this.metaService.listAccounts(user.orgId, user.id);
  }

  @Get('diagnostic/ad-accounts')
  @RequirePermissions(PERMISSIONS.META_CONNECT)
  @ApiOperation({
    summary: 'Full ad account diagnostic report — permissions, raw Graph API responses, DB state',
    description:
      'Calls GET /me/permissions, /me/adaccounts, /me/businesses, owned_ad_accounts, and client_ad_accounts. ' +
      'Returns a structured report showing exactly why ad accounts may be missing for this user. ' +
      'Also prints the full report to server logs.',
  })
  adAccountDiagnostic(@CurrentUser() user: AuthUser) {
    return this.metaDiagnostic.generateReport(user.orgId, user.id);
  }

  @Post('accounts/:accountId/sync-campaigns')
  @RequirePermissions(PERMISSIONS.META_CONNECT)
  syncCampaigns(@CurrentUser() user: AuthUser, @Param('accountId') accountId: string) {
    return this.metaService.syncCampaigns(user.orgId, accountId);
  }
  @Get('accounts/:accountId/campaigns')
  @RequirePermissions(PERMISSIONS.META_CONNECT)
  listCampaigns(@CurrentUser() user: AuthUser, @Param('accountId') accountId: string) {
    return this.metaService.listCampaigns(user.orgId, accountId);
  }

  @Get('campaigns/:campaignId/ad-sets')
  @RequirePermissions(PERMISSIONS.META_CONNECT)
  listAdSets(@CurrentUser() user: AuthUser, @Param('campaignId') campaignId: string) {
    return this.metaService.listAdSets(user.orgId, campaignId);
  }

  @Post('accounts/:accountId/sync-ad-sets/:campaignId')
  @RequirePermissions(PERMISSIONS.META_CONNECT)
  syncAdSets(@CurrentUser() user: AuthUser, @Param('campaignId') campaignId: string) {
    return this.metaService.syncAdSets(user.orgId, campaignId);
  }

  @Get('accounts/:accountId/cta-options')
  @RequirePermissions(PERMISSIONS.META_CONNECT)
  @ApiOperation({ summary: 'CTA buttons used on this ad account (from recent creatives + defaults)' })
  ctaOptions(@CurrentUser() user: AuthUser, @Param('accountId') accountId: string) {
    return this.metaService.getCtaOptions(user.orgId, accountId);
  }
}
