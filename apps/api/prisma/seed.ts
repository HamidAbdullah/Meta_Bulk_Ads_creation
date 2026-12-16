import './load-env';
import { PrismaClient, OrganizationRole } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { randomBytes } from 'crypto';
import { PERMISSIONS, PLATFORM_PERMISSIONS, ROLE_PERMISSIONS, ROLES } from '@bulk-ads/shared';

const prisma = new PrismaClient();

async function main() {
  for (const code of Object.values(PERMISSIONS)) {
    await prisma.permission.upsert({
      where: { code },
      update: {},
      create: { code, description: code },
    });
  }

  for (const code of Object.values(PLATFORM_PERMISSIONS)) {
    await prisma.permission.upsert({
      where: { code },
      update: {},
      create: { code, description: code },
    });
  }

  for (const [roleName, perms] of Object.entries(ROLE_PERMISSIONS)) {
    const role = await prisma.role.upsert({
      where: { name: roleName },
      update: {},
      create: { name: roleName, description: `${roleName} role` },
    });

    for (const permCode of perms) {
      const permission = await prisma.permission.findUnique({ where: { code: permCode } });
      if (permission) {
        await prisma.rolePermission.upsert({
          where: { roleId_permissionId: { roleId: role.id, permissionId: permission.id } },
          update: {},
          create: { roleId: role.id, permissionId: permission.id },
        });
      }
    }
  }

  const superAdminRole = await prisma.role.findUnique({ where: { name: ROLES.SUPER_ADMIN } });
  if (superAdminRole) {
    // The application has no password-auth endpoint. Keep the required legacy
    // column populated with an unreachable random value; provision admin access
    // by Facebook identity through the owner-approved process.
    const hash = await bcrypt.hash(randomBytes(32).toString('hex'), 12);
    const adminUser = await prisma.user.upsert({
      where: { email: 'admin@bulkads.local' },
      update: { roleId: superAdminRole.id },
      create: {
        email: 'admin@bulkads.local',
        passwordHash: hash,
        firstName: 'System',
        lastName: 'Admin',
        roleId: superAdminRole.id,
      },
    });

    const existingMembership = await prisma.organizationMember.findFirst({
      where: { userId: adminUser.id },
    });
    if (!existingMembership) {
      const org = await prisma.organization.create({
        data: { name: 'Platform Admin Workspace' },
      });
      await prisma.organizationMember.create({
        data: {
          organizationId: org.id,
          userId: adminUser.id,
          role: OrganizationRole.OWNER,
          isDefault: true,
        },
      });
    }
  }

  await prisma.systemSetting.upsert({
    where: { key: 'meta_api_version' },
    update: {},
    create: { key: 'meta_api_version', value: 'v21.0' },
  });
}

main()
  .then(() => console.log('Seed completed'))
  .catch(console.error)
  .finally(() => prisma.$disconnect());
