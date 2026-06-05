import { Controller, Get, Patch, Param, Body, Query } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { UsersService } from './users.service';
import { UpdateUserDto } from './dto/update-user.dto';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { PLATFORM_PERMISSIONS } from '@bulk-ads/shared';

@ApiTags('Users')
@ApiBearerAuth()
@Controller('users')
export class UsersController {
  constructor(private usersService: UsersService) {}

  @Get('roles/list')
  @RequirePermissions(PLATFORM_PERMISSIONS.ROLES_MANAGE)
  @ApiOperation({ summary: 'List roles and permissions' })
  roles() {
    return this.usersService.listRoles();
  }

  @Get()
  @RequirePermissions(PLATFORM_PERMISSIONS.USERS_READ)
  @ApiOperation({ summary: 'List users' })
  findAll(@Query('page') page?: string, @Query('limit') limit?: string) {
    const pageNum = page ? parseInt(page, 10) : 1;
    const limitNum = limit ? parseInt(limit, 10) : 20;
    return this.usersService.findAll(Number.isFinite(pageNum) ? pageNum : 1, Number.isFinite(limitNum) ? limitNum : 20);
  }

  @Patch(':id')
  @RequirePermissions(PLATFORM_PERMISSIONS.USERS_WRITE)
  @ApiOperation({ summary: 'Update user' })
  update(@Param('id') id: string, @Body() dto: UpdateUserDto) {
    return this.usersService.update(id, dto);
  }
}
