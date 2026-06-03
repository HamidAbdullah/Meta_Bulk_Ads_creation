import { Body, Controller, Get, Post, Query, Param } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { PERMISSIONS } from '@bulk-ads/shared';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { CampaignsService } from './campaigns.service';
import { CreateAdSetDto, CreateCampaignDto } from './dto/create-campaign.dto';

@ApiTags('Campaigns')
@ApiBearerAuth()
@Controller('campaigns')
export class CampaignsController {
  constructor(private campaignsService: CampaignsService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.META_CONNECT)
  @ApiOperation({ summary: 'List all campaigns (synced + platform-created)' })
  list(@CurrentUser() user: AuthUser, @Query('metaAccountId') metaAccountId?: string) {
    return this.campaignsService.listAll(user.id, metaAccountId);
  }

  @Post()
  @RequirePermissions(PERMISSIONS.META_CONNECT)
  @ApiOperation({ summary: 'Create campaign on Meta' })
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateCampaignDto) {
    return this.campaignsService.createCampaign(user.id, dto);
  }

  @Post(':campaignId/ad-sets')
  @RequirePermissions(PERMISSIONS.META_CONNECT)
  @ApiOperation({ summary: 'Create ad set on Meta' })
  createAdSet(@CurrentUser() user: AuthUser, @Param('campaignId') _id: string, @Body() dto: CreateAdSetDto) {
    return this.campaignsService.createAdSet(user.id, dto);
  }

  @Get('meta-accounts/:metaAccountId/pixels')
  @RequirePermissions(PERMISSIONS.META_CONNECT)
  pixels(@CurrentUser() user: AuthUser, @Param('metaAccountId') metaAccountId: string) {
    return this.campaignsService.getPixels(user.id, metaAccountId);
  }
}
