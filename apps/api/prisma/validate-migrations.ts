/**
 * Validates PostgreSQL connectivity and Prisma migration state.
 * Usage: pnpm --filter @bulk-ads/api db:validate
 */
import "./load-env";
import { PrismaClient } from "@prisma/client";

async function main() {
  const url = process.env.DATABASE_URL?.trim();
  console.log(`DATABASE_URL: ${url ? "configured" : "not configured"}`);
  if (!url) {
    console.error("❌ DATABASE_URL is not set");
    process.exit(1);
  }
  if (/^file:/i.test(url) || /sqlite/i.test(url)) {
    console.error("❌ SQLite is not supported. Use PostgreSQL.");
    process.exit(1);
  }
  if (!url.startsWith("postgresql://") && !url.startsWith("postgres://")) {
    console.error("❌ DATABASE_URL must use postgresql:// scheme");
    process.exit(1);
  }

  const prisma = new PrismaClient();
  try {
    await prisma.$connect();

    const [{ version }] = await prisma.$queryRaw<
      { version: string }[]
    >`SELECT version()`;
    console.log(`✓ PostgreSQL: ${version.split(",")[0]}`);

    const migrations = await prisma.$queryRaw<
      { migration_name: string; finished_at: Date | null }[]
    >`
      SELECT migration_name, finished_at
      FROM _prisma_migrations
      ORDER BY finished_at NULLS FIRST, migration_name
    `;

    if (migrations.length === 0) {
      console.error("❌ No migrations found. Run: npx prisma migrate deploy");
      process.exit(1);
    }

    const failed = migrations.filter((m) => !m.finished_at);
    if (failed.length > 0) {
      console.error(
        `❌ Failed/pending migrations: ${failed.map((m) => m.migration_name).join(", ")}`,
      );
      process.exit(1);
    }

    console.log(`✓ ${migrations.length} migration(s) applied`);

    const tables = await prisma.$queryRaw<{ count: bigint }[]>`
      SELECT COUNT(*)::bigint AS count
      FROM information_schema.tables
      WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
    `;
    console.log(`✓ ${tables[0].count} tables in public schema`);

    const indexes = await prisma.$queryRaw<{ count: bigint }[]>`
      SELECT COUNT(*)::bigint AS count
      FROM pg_indexes
      WHERE schemaname = 'public'
    `;
    console.log(`✓ ${indexes[0].count} indexes`);

    console.log("\n✅ Database migration validation passed");
  } catch (err) {
    console.error(
      "❌ Validation failed:",
      err instanceof Error ? err.message : err,
    );
    process.exit(1);
  } finally {
    await prisma.$disconnect();
  }
}

main();
