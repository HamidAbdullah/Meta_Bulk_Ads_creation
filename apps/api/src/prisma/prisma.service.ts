import { Injectable, OnModuleInit, OnModuleDestroy, Logger } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { buildPooledDatabaseUrl } from '../config/database.config';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name);

  constructor() {
    const rawUrl = process.env.DATABASE_URL;
    const pooledUrl = rawUrl ? buildPooledDatabaseUrl(rawUrl) : undefined;

    super({
      datasources: pooledUrl ? { db: { url: pooledUrl } } : undefined,
      log:
        process.env.NODE_ENV === 'development'
          ? [{ emit: 'event', level: 'warn' }, { emit: 'event', level: 'error' }]
          : [{ emit: 'event', level: 'error' }],
    });
  }

  async onModuleInit() {
    await this.$connect();
    this.logger.log('Connected to PostgreSQL');
  }

  async onModuleDestroy() {
    await this.$disconnect();
  }

  /** Verify DB engine and migration state at startup */
  async validateConnection(): Promise<{ engine: string; migrationCount: number }> {
    const [{ version }] = await this.$queryRaw<{ version: string }[]>`SELECT version()`;
    if (!version.toLowerCase().includes('postgresql')) {
      throw new Error(`Expected PostgreSQL but connected to: ${version.slice(0, 80)}`);
    }

    const [{ count }] = await this.$queryRaw<{ count: bigint }[]>`
      SELECT COUNT(*)::bigint AS count
      FROM _prisma_migrations
      WHERE finished_at IS NOT NULL
    `;

    const migrationCount = Number(count);
    if (migrationCount === 0) {
      throw new Error(
        'No Prisma migrations applied. Run: cd apps/api && npx prisma migrate deploy',
      );
    }

    const pending = await this.$queryRaw<{ migration_name: string }[]>`
      SELECT migration_name
      FROM _prisma_migrations
      WHERE finished_at IS NULL
      LIMIT 1
    `;
    if (pending.length > 0) {
      throw new Error(`Pending migration failed: ${pending[0].migration_name}`);
    }

    return { engine: 'postgresql', migrationCount };
  }
}
