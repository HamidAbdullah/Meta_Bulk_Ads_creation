/**
 * Read-only tenant + Facebook account audit. Safe to run in any environment.
 * Usage: pnpm --filter @bulk-ads/api audit:tenant
 */
import './load-env';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function countOrphans(
  label: string,
  find: () => Promise<number>,
): Promise<{ label: string; count: number }> {
  return { label, count: await find() };
}

async function main() {
  const tenantTables = [
    { table: 'facebook_accounts', count: () => prisma.facebookAccount.count({ where: { organizationId: null } }) },
    { table: 'meta_businesses', count: () => prisma.metaBusiness.count({ where: { organizationId: null } }) },
    { table: 'meta_accounts', count: () => prisma.metaAccount.count({ where: { organizationId: null } }) },
    { table: 'campaigns', count: () => prisma.campaign.count({ where: { organizationId: null } }) },
    { table: 'upload_jobs', count: () => prisma.uploadJob.count({ where: { organizationId: null } }) },
    { table: 'creative_groups', count: () => prisma.creativeGroup.count({ where: { organizationId: null } }) },
    { table: 'assets', count: () => prisma.asset.count({ where: { organizationId: null } }) },
    { table: 'meta_creatives', count: () => prisma.metaCreative.count({ where: { organizationId: null } }) },
    { table: 'meta_ads', count: () => prisma.metaAd.count({ where: { organizationId: null } }) },
  ] as const;

  console.log('=== Tenant organizationId null counts ===');
  for (const t of tenantTables) {
    console.log(`  ${t.table}: ${await t.count()}`);
  }

  console.log('\n=== Cross-tenant reference checks ===');
  const crossTenantJobs = await prisma.$queryRaw<Array<{ count: bigint }>>`
    SELECT COUNT(*) as count FROM upload_jobs j
    INNER JOIN meta_accounts m ON j.meta_account_id = m.id
    WHERE j.organization_id IS NOT NULL AND m.organization_id IS NOT NULL
      AND j.organization_id != m.organization_id
  `;
  console.log(`  upload_jobs.meta_account org mismatch: ${Number(crossTenantJobs[0]?.count ?? 0)}`);

  const crossTenantCampaigns = await prisma.$queryRaw<Array<{ count: bigint }>>`
    SELECT COUNT(*) as count FROM campaigns c
    INNER JOIN meta_accounts m ON c.meta_account_id = m.id
    WHERE c.organization_id IS NOT NULL AND m.organization_id IS NOT NULL
      AND c.organization_id != m.organization_id
  `;
  console.log(`  campaigns.meta_account org mismatch: ${Number(crossTenantCampaigns[0]?.count ?? 0)}`);

  const fbOrphanOrg = await prisma.facebookAccount.count({
    where: { organizationId: { not: null }, organization: null },
  });
  console.log(`  facebook_accounts broken org FK: ${fbOrphanOrg}`);

  console.log('\n=== Facebook accounts ===');
  const fbTotal = await prisma.facebookAccount.count();
  const byStatus = await prisma.facebookAccount.groupBy({
    by: ['tokenStatus'],
    _count: true,
  });
  console.log(`  Total: ${fbTotal}`);
  for (const row of byStatus) {
    console.log(`  tokenStatus=${row.tokenStatus}: ${row._count}`);
  }

  const staleDays = 90;
  const staleCutoff = new Date();
  staleCutoff.setDate(staleCutoff.getDate() - staleDays);
  const stale = await prisma.facebookAccount.count({
    where: {
      tokenStatus: 'ACTIVE',
      OR: [
        { lastSyncedAt: { lt: staleCutoff } },
        { lastSyncedAt: null, updatedAt: { lt: staleCutoff } },
      ],
    },
  });
  console.log(`  Stale ACTIVE (no sync >${staleDays}d): ${stale}`);

  const expired = await prisma.facebookAccount.count({
    where: {
      tokenExpiresAt: { lt: new Date() },
      tokenStatus: { not: 'REVOKED' },
    },
  });
  console.log(`  Expired token but not REVOKED: ${expired}`);

  const duplicateFb = await prisma.$queryRaw<Array<{ organization_id: string; facebook_user_id: string; cnt: bigint }>>`
    SELECT organization_id, facebook_user_id, COUNT(*) as cnt
    FROM facebook_accounts
    WHERE organization_id IS NOT NULL
    GROUP BY organization_id, facebook_user_id
    HAVING COUNT(*) > 1
  `;
  console.log(`  Duplicate (org, facebookUserId) pairs: ${duplicateFb.length}`);

  const fbNoOrg = await prisma.facebookAccount.count({ where: { organizationId: null } });
  console.log(`  Orphaned (no organizationId): ${fbNoOrg}`);

  const fbNoMeta = await prisma.facebookAccount.count({
    where: {
      organizationId: { not: null },
      metaAccounts: { none: {} },
      metaAdAccounts: { none: {} },
    },
  });
  console.log(`  Connected but no synced ad accounts: ${fbNoMeta}`);

  const orgsWithoutSub = await prisma.organization.count({
    where: { subscription: null },
  });
  const usersWithoutOrg = await prisma.user.count({
    where: { organizationMembers: { none: {} } },
  });
  console.log('\n=== Organization health ===');
  console.log(`  Orgs without subscription: ${orgsWithoutSub}`);
  console.log(`  Users without org membership: ${usersWithoutOrg}`);

  console.log('\n=== Summary JSON ===');
  console.log(
    JSON.stringify(
      {
        tenantNullCounts: Object.fromEntries(
          await Promise.all(tenantTables.map(async (t) => [t.table, await t.count()])),
        ),
        crossTenantJobMismatch: Number(crossTenantJobs[0]?.count ?? 0),
        crossTenantCampaignMismatch: Number(crossTenantCampaigns[0]?.count ?? 0),
        facebook: {
          total: fbTotal,
          byStatus: Object.fromEntries(byStatus.map((r) => [r.tokenStatus, r._count])),
          staleActive: stale,
          expiredNotRevoked: expired,
          duplicatePairs: duplicateFb.length,
          orphaned: fbNoOrg,
          noSyncedAccounts: fbNoMeta,
        },
        orgsWithoutSub,
        usersWithoutOrg,
      },
      null,
      2,
    ),
  );
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
