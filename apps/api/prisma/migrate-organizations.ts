/**
 * Backfills organization tenancy for existing user-centric data.
 * Safe to run multiple times (idempotent).
 *
 * Usage: pnpm --filter @bulk-ads/api org:migrate
 */
import './load-env';
import {
  PrismaClient,
  OrganizationRole,
  SubscriptionPlan,
  SubscriptionStatus,
} from '@prisma/client';

const prisma = new PrismaClient();

function workspaceName(firstName: string | null, lastName: string | null, email: string): string {
  const display = [firstName, lastName].filter(Boolean).join(' ').trim();
  return display ? `${display} Workspace` : `${email.split('@')[0]} Workspace`;
}

async function ensureOrganizationForUser(userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) return null;

  let membership = await prisma.organizationMember.findFirst({
    where: { userId, isDefault: true },
    include: { organization: true },
  });
  if (!membership) {
    membership = await prisma.organizationMember.findFirst({
      where: { userId },
      include: { organization: true },
      orderBy: { createdAt: 'asc' },
    });
  }

  if (membership) return membership;

  const orgName = workspaceName(user.firstName, user.lastName, user.email);
  return prisma.$transaction(async (tx) => {
    const org = await tx.organization.create({ data: { name: orgName } });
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

async function backfillTenantData(userId: string, organizationId: string) {
  await prisma.facebookAccount.updateMany({
    where: { userId, organizationId: null },
    data: { organizationId },
  });

  await prisma.metaBusiness.updateMany({
    where: { userId, organizationId: null },
    data: { organizationId },
  });

  await prisma.metaAccount.updateMany({
    where: { userId, organizationId: null },
    data: { organizationId },
  });

  const metaAccountIds = (
    await prisma.metaAccount.findMany({
      where: { organizationId },
      select: { id: true },
    })
  ).map((a) => a.id);

  if (metaAccountIds.length > 0) {
    await prisma.campaign.updateMany({
      where: { metaAccountId: { in: metaAccountIds }, organizationId: null },
      data: { organizationId },
    });
  }

  await prisma.uploadJob.updateMany({
    where: { userId, organizationId: null },
    data: { organizationId },
  });

  const jobIds = (
    await prisma.uploadJob.findMany({
      where: { organizationId },
      select: { id: true },
    })
  ).map((j) => j.id);

  if (jobIds.length > 0) {
    await prisma.creativeGroup.updateMany({
      where: { uploadJobId: { in: jobIds }, organizationId: null },
      data: { organizationId },
    });
  }

  const groupIds = (
    await prisma.creativeGroup.findMany({
      where: { organizationId },
      select: { id: true },
    })
  ).map((g) => g.id);

  if (groupIds.length > 0) {
    await prisma.asset.updateMany({
      where: { creativeGroupId: { in: groupIds }, organizationId: null },
      data: { organizationId },
    });
    await prisma.metaCreative.updateMany({
      where: { creativeGroupId: { in: groupIds }, organizationId: null },
      data: { organizationId },
    });
    await prisma.metaAd.updateMany({
      where: { creativeGroupId: { in: groupIds }, organizationId: null },
      data: { organizationId },
    });
  }
}

async function ensureSelectedMetaAccount(organizationId: string) {
  const org = await prisma.organization.findUnique({
    where: { id: organizationId },
    select: { selectedMetaAccountId: true },
  });
  if (org?.selectedMetaAccountId) return;

  const selectedAdAccount = await prisma.metaAdAccount.findFirst({
    where: { isSelected: true, facebookAccount: { organizationId } },
    include: { metaAccount: true },
  });
  if (selectedAdAccount?.metaAccount) {
    await prisma.organization.update({
      where: { id: organizationId },
      data: { selectedMetaAccountId: selectedAdAccount.metaAccount.id },
    });
    return;
  }

  const firstAccount = await prisma.metaAccount.findFirst({
    where: { organizationId, isActive: true },
    orderBy: { createdAt: 'asc' },
  });
  if (firstAccount) {
    await prisma.organization.update({
      where: { id: organizationId },
      data: { selectedMetaAccountId: firstAccount.id },
    });
  }
}

async function main() {
  const users = await prisma.user.findMany({ select: { id: true, email: true } });
  console.log(`Migrating ${users.length} user(s) to organization tenancy…`);

  for (const user of users) {
    const membership = await ensureOrganizationForUser(user.id);
    if (!membership) {
      console.warn(`  Skipped unknown user ${user.id}`);
      continue;
    }

    const orgId = membership.organizationId;
    await backfillTenantData(user.id, orgId);
    await ensureSelectedMetaAccount(orgId);
    console.log(`  ✓ ${user.email} → org "${membership.organization.name}" (${orgId})`);
  }

  const orphans = {
    metaAccounts: await prisma.metaAccount.count({ where: { organizationId: null } }),
    uploadJobs: await prisma.uploadJob.count({ where: { organizationId: null } }),
    campaigns: await prisma.campaign.count({ where: { organizationId: null } }),
  };

  if (orphans.metaAccounts || orphans.uploadJobs || orphans.campaigns) {
    console.warn('Remaining rows without organizationId:', orphans);
  } else {
    console.log('All tenant rows have organizationId.');
  }
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
