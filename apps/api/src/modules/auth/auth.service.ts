import {
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { OrganizationService } from '../organization/organization.service';
import { AuthTokenService } from './auth-token.service';
import { CreditsService } from '../billing/credits.service';

@Injectable()
export class AuthService {
  constructor(
    private prisma: PrismaService,
    private orgService: OrganizationService,
    private authToken: AuthTokenService,
    private credits: CreditsService,
  ) {}

  async refresh(refreshToken: string) {
    const stored = await this.prisma.refreshToken.findUnique({
      where: { token: refreshToken },
      include: { user: { include: { role: true } } },
    });
    if (!stored || stored.expiresAt < new Date() || stored.user.status !== 'ACTIVE') {
      if (stored && stored.user.status !== 'ACTIVE') {
        await this.prisma.refreshToken.delete({ where: { id: stored.id } });
      }
      throw new UnauthorizedException('Invalid refresh token');
    }

    await this.prisma.refreshToken.delete({ where: { id: stored.id } });
    return this.authToken.issueTokens(stored.user.id);
  }

  async logout(refreshToken: string) {
    await this.prisma.refreshToken.deleteMany({ where: { token: refreshToken } });
    return { success: true };
  }

  async getProfile(userId: string) {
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

    const credits = authUser.orgId
      ? await this.credits.getWalletSummary(authUser.orgId)
      : null;

    return {
      ...authUser,
      firstName: user.firstName ?? undefined,
      lastName: user.lastName ?? undefined,
      availableCredits: credits?.available ?? 0,
      reservedCredits: credits?.reserved ?? 0,
      usedCredits: credits?.usedThisPeriod ?? 0,
      monthlyGrant: credits?.monthlyGrant ?? 0,
      currentPlan: credits?.plan ?? 'free',
      nextRenewal: credits?.nextRenewal ?? null,
      lifetimeUsed: credits?.lifetimeUsed ?? 0,
      lifetimeGranted: credits?.lifetimeGranted ?? 0,
      lifetimePurchased: credits?.lifetimePurchased ?? 0,
      credits,
    };
  }
}
