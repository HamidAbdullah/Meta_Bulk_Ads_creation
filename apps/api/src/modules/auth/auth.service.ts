import {
  Injectable,
  UnauthorizedException,
  ConflictException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { OrganizationService } from '../organization/organization.service';
import { AuthTokenService } from './auth-token.service';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { AuthUser } from '../../common/decorators/current-user.decorator';
import * as bcrypt from 'bcrypt';
import { ROLES } from '@bulk-ads/shared';

@Injectable()
export class AuthService {
  constructor(
    private prisma: PrismaService,
    private audit: AuditService,
    private orgService: OrganizationService,
    private authToken: AuthTokenService,
  ) {}

  async register(dto: RegisterDto) {
    const existing = await this.prisma.user.findUnique({ where: { email: dto.email } });
    if (existing) throw new ConflictException('Email already registered');

    const userRole = await this.prisma.role.findUnique({ where: { name: ROLES.USER } });
    if (!userRole) throw new Error('Default USER role not seeded');

    const passwordHash = await bcrypt.hash(dto.password, 12);
    const user = await this.prisma.user.create({
      data: {
        email: dto.email,
        passwordHash,
        firstName: dto.firstName,
        lastName: dto.lastName,
        roleId: userRole.id,
      },
    });

    await this.orgService.provisionDefaultOrganization(user.id);
    return this.authToken.issueTokens(user.id);
  }

  async login(dto: LoginDto, ip?: string, userAgent?: string) {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email },
      include: { role: true },
    });
    if (!user || user.status !== 'ACTIVE') {
      throw new UnauthorizedException('Invalid credentials');
    }

    const valid = await bcrypt.compare(dto.password, user.passwordHash);
    if (!valid) throw new UnauthorizedException('Invalid credentials');

    await this.audit.log({
      userId: user.id,
      action: 'LOGIN',
      resource: 'auth',
      ipAddress: ip,
      userAgent,
    });

    await this.orgService.getDefaultMembership(user.id);
    return this.authToken.issueTokens(user.id);
  }

  async refresh(refreshToken: string) {
    const stored = await this.prisma.refreshToken.findUnique({
      where: { token: refreshToken },
      include: { user: { include: { role: true } } },
    });
    if (!stored || stored.expiresAt < new Date()) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    await this.prisma.refreshToken.delete({ where: { id: stored.id } });
    return this.authToken.issueTokens(stored.user.id);
  }

  async logout(refreshToken: string) {
    await this.prisma.refreshToken.deleteMany({ where: { token: refreshToken } });
    return { success: true };
  }

  async getProfile(userId: string): Promise<AuthUser & { firstName?: string; lastName?: string }> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { role: true },
    });
    if (!user) throw new UnauthorizedException();

    const authUser = await this.orgService.buildAuthContext(
      user.id,
      user.email,
      user.role.name,
      user.roleId,
    );

    return {
      ...authUser,
      firstName: user.firstName ?? undefined,
      lastName: user.lastName ?? undefined,
    };
  }
}
