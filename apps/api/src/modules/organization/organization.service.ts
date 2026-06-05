import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  ORG_ROLE_PERMISSIONS,
  ORG_ROLES,
  ROLES,
  type OrgRoleName,
} from '@bulk-ads/shared';
import { OrganizationRole, SubscriptionPlan, SubscriptionStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import type { AuthUser } from '../../common/decorators/current-user.decorator';

export interface OrganizationContext {
  orgId: string;
  orgRole: OrganizationRole;
  orgName: string;
}

@Injectable()
export class OrganizationService {
  constructor(private prisma: PrismaService) {}

  /** Resolve permissions for JWT from platform role + org membership */
  resolvePermissions(platformRoleName: string, orgRole: OrganizationRole): string[] {
    if (platformRoleName === ROLES.SUPER_ADMIN || platformRoleName === ROLES.ADMIN) {
      return ORG_ROLE_PERMISSIONS[ORG_ROLES.OWNER];
    }
    return ORG_ROLE_PERMISSIONS[orgRole as OrgRoleName] ?? ORG_ROLE_PERMISSIONS[ORG_ROLES.VIEWER];
  }

  isPlatformSuperAdmin(platformRoleName: string): boolean {
    return platformRoleName === ROLES.SUPER_ADMIN || platformRoleName === ROLES.ADMIN;
  }

  async getDefaultMembership(userId: string) {
    let membership = await this.prisma.organizationMember.findFirst({
      where: { userId, isDefault: true },
      include: { organization: true },
    });
    if (!membership) {
      membership = await this.prisma.organizationMember.findFirst({
        where: { userId },
        include: { organization: true },
        orderBy: { createdAt: 'asc' },
      });
    }
    if (!membership) {
      return this.provisionDefaultOrganization(userId);
    }
    return membership;
  }

  async provisionDefaultOrganization(userId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('User not found');

    const displayName = [user.firstName, user.lastName].filter(Boolean).join(' ').trim();
    const orgName = displayName ? `${displayName} Workspace` : `${user.email.split('@')[0]} Workspace`;

    return this.prisma.$transaction(async (tx) => {
      const org = await tx.organization.create({
        data: { name: orgName },
      });
      await tx.subscription.create({
        data: {
          organizationId: org.id,
          plan: SubscriptionPlan.FREE,
          status: SubscriptionStatus.ACTIVE,
        },
      });
      const member = await tx.organizationMember.create({
        data: {
          organizationId: org.id,
          userId,
          role: OrganizationRole.OWNER,
          isDefault: true,
        },
        include: { organization: true },
      });
      return member;
    });
  }

  async buildAuthContext(
    userId: string,
    email: string,
    platformRoleName: string,
    platformRoleId: string,
  ): Promise<AuthUser> {
    const membership = await this.getDefaultMembership(userId);
    const orgRole = membership.role;
    const permissions = this.resolvePermissions(platformRoleName, orgRole);

    return {
      id: userId,
      email,
      roleId: platformRoleId,
      roleName: platformRoleName,
      orgId: membership.organizationId,
      orgRole,
      orgName: membership.organization.name,
      permissions,
      isPlatformSuperAdmin: this.isPlatformSuperAdmin(platformRoleName),
    };
  }

  assertOrgAccess(user: AuthUser, organizationId?: string): void {
    const targetOrgId = organizationId ?? user.orgId;
    if (user.orgId !== targetOrgId) {
      throw new ForbiddenException('You do not belong to this organization');
    }
  }

  async assertJobInOrg(jobId: string, orgId: string): Promise<void> {
    const job = await this.prisma.uploadJob.findFirst({
      where: { id: jobId, organizationId: orgId },
      select: { id: true },
    });
    if (!job) {
      throw new ForbiddenException('Job not found in your organization');
    }
  }

  orgWhere(orgId: string) {
    return { organizationId: orgId };
  }
}
