 import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { randomBytes } from 'crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { OrganizationService } from '../organization/organization.service';
import type { AuthUser } from '../../common/decorators/current-user.decorator';

@Injectable()
export class AuthTokenService {
  constructor(
    private prisma: PrismaService,
    private jwt: JwtService,
    private config: ConfigService,
    private orgService: OrganizationService,
  ) {}

  async issueTokens(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { role: true },
    });
    if (!user) {
      throw new Error('User not found for token issuance');
    }

    const authUser = await this.orgService.buildAuthContext(
      user.id,
      user.email,
      user.role.name,
      user.roleId,
    );

    const payload = {
      sub: authUser.id,
      email: authUser.email,
      roleId: authUser.roleId,
      roleName: authUser.roleName,
      orgId: authUser.orgId,
      orgRole: authUser.orgRole,
      orgName: authUser.orgName,
      permissions: authUser.permissions,
      isPlatformSuperAdmin: authUser.isPlatformSuperAdmin,
    };

    const accessToken = this.jwt.sign(payload);
    const refreshToken = randomBytes(48).toString('hex');
    const refreshDays = parseInt(this.config.get('JWT_REFRESH_EXPIRES_DAYS', '7'), 10);
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + refreshDays);

    await this.prisma.refreshToken.create({
      data: { token: refreshToken, userId, expiresAt },
    });

    return {
      accessToken,
      refreshToken,
      expiresIn: this.config.get('JWT_EXPIRES_IN', '15m'),
      user: this.toClientUser(authUser),
    };
  }

  toClientUser(authUser: AuthUser) {
    return {
      id: authUser.id,
      email: authUser.email,
      roleName: authUser.roleName,
      orgId: authUser.orgId,
      orgRole: authUser.orgRole,
      orgName: authUser.orgName,
      permissions: authUser.permissions,
    };
  }
}
