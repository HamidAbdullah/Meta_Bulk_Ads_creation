import { Controller, Get, Query, ParseIntPipe, DefaultValuePipe } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { PERMISSIONS } from '@bulk-ads/shared';
import { CreativesService } from './creatives.service';

@ApiTags('creatives')
@ApiBearerAuth()
@Controller('creatives')
export class CreativesController {
  constructor(private creatives: CreativesService) {}

  @Get()
  @RequirePermissions(PERMISSIONS.JOBS_READ)
  @ApiOperation({ summary: 'List creative groups across upload jobs' })
  list(
    @CurrentUser() user: AuthUser,
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number,
    @Query('limit', new DefaultValuePipe(50), ParseIntPipe) limit: number,
    @Query('metaAccountId') metaAccountId?: string,
  ) {
    return this.creatives.list(user.id, user.roleName, page, limit, metaAccountId);
  }
}
