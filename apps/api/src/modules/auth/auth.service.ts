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
import { FirebaseEmailAuthDto } from './dto/firebase-email-auth.dto';
import { AuthUser } from '../../common/decorators/current-user.decorator';
import * as bcrypt from 'bcrypt';
import { randomBytes } from 'crypto';
import { ROLES } from '@bulk-ads/shared';
import { FirebaseIdTokenService } from './firebase-id-token.service';

@Injectable()
export class AuthService {
  constructor(
    private prisma: PrismaService,
    private audit: AuditService,
    private orgService: OrganizationService,
    private authToken: AuthTokenService,
    private firebaseIdToken: FirebaseIdTokenService,
  ) {}

  private splitFullName(fullName?: string | null): { firstName?: string; lastName?: string } {
    const parts = fullName?.trim().split(/\s+/).filter(Boolean) ?? [];
    if (parts.length === 0) return {};
    if (parts.length === 1) return { firstName: parts[0] };
    return {
      firstName: parts[0],
      lastName: parts.slice(1).join(' '),
    };
  }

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

  async firebaseEmailLogin(dto: FirebaseEmailAuthDto, ip?: string, userAgent?: string) {
    const identity = await this.firebaseIdToken.verifyIdToken(dto.idToken);
    const email = identity.email?.trim().toLowerCase();

    if (!email) {
      throw new UnauthorizedException('Firebase account does not include an email address');
    }

    const fullName = dto.fullName?.trim() || identity.displayName?.trim();
    const name = this.splitFullName(fullName);
    const userRole = await this.prisma.role.findUnique({ where: { name: ROLES.USER } });
    if (!userRole) throw new Error('Default USER role not seeded');

    let user = await this.prisma.user.findUnique({
      where: { email },
      include: { role: true },
    });

    if (!user) {
      const passwordHash = await bcrypt.hash(randomBytes(48).toString('hex'), 12);
      user = await this.prisma.user.create({
        data: {
          email,
          passwordHash,
          firstName: name.firstName,
          lastName: name.lastName,
          roleId: userRole.id,
        },
        include: { role: true },
      });
      await this.orgService.provisionDefaultOrganization(user.id);
    } else {
      if (user.status !== 'ACTIVE') {
        throw new UnauthorizedException('Account is not active');
      }

      const updateData: { firstName?: string; lastName?: string } = {};
      if (!user.firstName && name.firstName) updateData.firstName = name.firstName;
      if (!user.lastName && name.lastName) updateData.lastName = name.lastName;

      if (Object.keys(updateData).length > 0) {
        user = await this.prisma.user.update({
          where: { id: user.id },
          data: updateData,
          include: { role: true },
        });
      }
      await this.orgService.getDefaultMembership(user.id);
    }

    await this.audit.log({
      userId: user.id,
      action: 'FIREBASE_EMAIL_LOGIN',
      resource: 'auth',
      metadata: {
        firebaseUid: identity.firebaseUid,
        emailVerified: identity.emailVerified ?? null,
      },
      ipAddress: ip,
      userAgent,
    });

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
