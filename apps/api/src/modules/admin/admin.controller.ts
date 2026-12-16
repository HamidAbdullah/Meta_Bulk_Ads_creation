import { Body, Controller, ForbiddenException, Get, Post, Query } from '@nestjs/common';
import { ApiTags, ApiBearerAuth, ApiOperation } from '@nestjs/swagger';
import { AuditService } from '../audit/audit.service';
import { CreditsService } from '../billing/credits.service';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import { PLATFORM_PERMISSIONS } from '@bulk-ads/shared';
import { IsInt, IsNotEmpty, IsString, IsUUID } from 'class-validator';

class AdminCreditAdjustDto {
  @IsUUID()
  organizationId!: string;

  @IsInt()
  amount!: number;

  @IsString()
  @IsNotEmpty()
  reason!: string;
}

@ApiTags('Admin')
@ApiBearerAuth()
@Controller('admin')
export class AdminController {
  constructor(
    private audit: AuditService,
    private credits: CreditsService,
  ) {}

  @Get('audit-logs')
  @RequirePermissions(PLATFORM_PERMISSIONS.LOGS_READ)
  @ApiOperation({ summary: 'View audit logs' })
  auditLogs(@Query('page') page?: number, @Query('limit') limit?: number) {
    return this.audit.findAll({ page, limit });
  }

  @Get('credits/ledger')
  @RequirePermissions(PLATFORM_PERMISSIONS.LOGS_READ)
  @ApiOperation({ summary: 'View credit ledger for an organization' })
  creditLedger(
    @CurrentUser() user: AuthUser,
    @Query('organizationId') organizationId: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    this.assertPlatformAdmin(user);
    return this.credits.getHistory(organizationId, {
      page: page ? Number(page) : 1,
      limit: limit ? Number(limit) : 50,
    });
  }

  @Post('credits/adjust')
  @RequirePermissions(PLATFORM_PERMISSIONS.LOGS_READ)
  @ApiOperation({ summary: 'Grant or deduct organization credits' })
  async adjustCredits(@CurrentUser() user: AuthUser, @Body() body: AdminCreditAdjustDto) {
    this.assertPlatformAdmin(user);
    const wallet = await this.credits.adminAdjust({
      organizationId: body.organizationId,
      amount: body.amount,
      reason: body.reason,
      actorUserId: user.id,
    });
    await this.audit.log({
      userId: user.id,
      action: 'CREDITS_ADJUST',
      resource: 'organization',
      resourceId: body.organizationId,
      metadata: { amount: body.amount, reason: body.reason },
    });
    return {
      organizationId: body.organizationId,
      balance: wallet.balance,
      reserved: wallet.reserved,
    };
  }

  private assertPlatformAdmin(user: AuthUser) {
    if (!user.isPlatformSuperAdmin) {
      throw new ForbiddenException('Platform administrator access required');
    }
  }
}
