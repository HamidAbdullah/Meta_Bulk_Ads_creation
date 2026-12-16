import { BadRequestException, Body, Controller, Get, Post, Patch, Query, Param } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { PERMISSIONS } from '@bulk-ads/shared';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { CampaignsService } from './campaigns.service';
import { CreateAdSetDto, CreateCampaignDto } from './dto/create-campaign.dto';
import { UpdateCampaignDto, UpdateAdSetDto } from './dto/update-campaign.dto';

@ApiTags('Campaigns')
@ApiBearerAuth()
@Controller('campaigns')
export class CampaignsController {
  constructor(private campaignsService: CampaignsService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.META_CONNECT)
  @ApiOperation({ summary: 'List all campaigns (synced + platform-created)' })
  list(@CurrentUser() user: AuthUser, @Query('metaAccountId') metaAccountId?: string) {
    return this.campaignsService.listAll(user, metaAccountId);
  }

  @Post()
  @RequirePermissions(PERMISSIONS.META_CONNECT)
  @ApiOperation({ summary: 'Create campaign on Meta' })
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateCampaignDto) {
    return this.campaignsService.createCampaign(user, dto);
  }

  @Patch(':campaignId')
  @RequirePermissions(PERMISSIONS.META_CONNECT)
  @ApiOperation({ summary: 'Update campaign on Meta' })
  updateCampaign(
    @CurrentUser() user: AuthUser,
    @Param('campaignId') campaignId: string,
    @Body() dto: UpdateCampaignDto,
  ) {
    return this.campaignsService.updateCampaign(user, campaignId, dto);
  }

  @Post(':campaignId/ad-sets')
  @RequirePermissions(PERMISSIONS.META_CONNECT)
  @ApiOperation({ summary: 'Create ad set on Meta' })
  createAdSet(@CurrentUser() user: AuthUser, @Param('campaignId') campaignId: string, @Body() dto: CreateAdSetDto) {
    if (dto.campaignId !== campaignId) {
      throw new BadRequestException('Route campaignId must match body campaignId');
    }
    return this.campaignsService.createAdSet(user, dto);
  }

  @Patch('ad-sets/:adSetId')
  @RequirePermissions(PERMISSIONS.META_CONNECT)
  @ApiOperation({ summary: 'Update ad set on Meta' })
  updateAdSet(
    @CurrentUser() user: AuthUser,
    @Param('adSetId') adSetId: string,
    @Body() dto: UpdateAdSetDto,
  ) {
    return this.campaignsService.updateAdSet(user, adSetId, dto);
  }

  @Get('meta-accounts/:metaAccountId/pixels')
  @RequirePermissions(PERMISSIONS.META_CONNECT)
  pixels(@CurrentUser() user: AuthUser, @Param('metaAccountId') metaAccountId: string) {
    return this.campaignsService.getPixels(user, metaAccountId);
  }
}
