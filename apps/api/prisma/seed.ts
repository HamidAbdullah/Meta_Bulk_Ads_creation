import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { PERMISSIONS, ROLE_PERMISSIONS, ROLES } from '@bulk-ads/shared';

const prisma = new PrismaClient();

async function main() {
  for (const code of Object.values(PERMISSIONS)) {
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

  const adminRole = await prisma.role.findUnique({ where: { name: ROLES.ADMIN } });
  if (adminRole) {
    const hash = await bcrypt.hash('Admin123!@#', 12);
    await prisma.user.upsert({
      where: { email: 'admin@bulkads.local' },
      update: {},
      create: {
        email: 'admin@bulkads.local',
        passwordHash: hash,
        firstName: 'System',
        lastName: 'Admin',
        roleId: adminRole.id,
      },
    });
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
