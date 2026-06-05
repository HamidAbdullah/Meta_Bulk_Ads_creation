/** PostgreSQL-only database configuration and production readiness checks */

const SQLITE_PATTERNS = [/^file:/i, /sqlite/i];

export function parseDatabaseUrl(url?: string): URL | null {
  const trimmed = url?.trim();
  if (!trimmed) return null;
  try {
    return new URL(trimmed);
  } catch {
    return null;
  }
}

export function isPostgresUrl(url?: string): boolean {
  const parsed = parseDatabaseUrl(url);
  if (!parsed) return false;
  return parsed.protocol === 'postgresql:' || parsed.protocol === 'postgres:';
}

export function isSqliteUrl(url?: string): boolean {
  const trimmed = url?.trim();
  if (!trimmed) return false;
  return SQLITE_PATTERNS.some((pattern) => pattern.test(trimmed));
}

/** Reject SQLite in every environment — local, staging, and production use PostgreSQL */
export function assertPostgresDatabaseUrl(): void {
  const url = process.env.DATABASE_URL;
  if (!url?.trim()) {
    throw new Error(
      'DATABASE_URL is required. Use PostgreSQL, e.g. postgresql://bulkads:bulkads@localhost:5432/bulkads?schema=public',
    );
  }
  if (isSqliteUrl(url)) {
    throw new Error(
      'SQLite is not supported. Set DATABASE_URL to a PostgreSQL connection string. Start Postgres with: pnpm db:up',
    );
  }
  if (!isPostgresUrl(url)) {
    throw new Error(
      `DATABASE_URL must use the postgresql:// scheme (got "${url.split('@').pop()?.split('?')[0] ?? 'invalid'}").`,
    );
  }
}

/** Production/staging: require direct URL for migrations and sensible pool limits */
export function assertProductionDatabaseConfig(): void {
  if (process.env.NODE_ENV !== 'production') return;

  assertPostgresDatabaseUrl();

  const directUrl = process.env.DIRECT_DATABASE_URL?.trim();
  if (!directUrl) {
    throw new Error(
      'DIRECT_DATABASE_URL is required in production for schema migrations (direct Postgres, not a pooler).',
    );
  }
  if (!isPostgresUrl(directUrl)) {
    throw new Error('DIRECT_DATABASE_URL must be a PostgreSQL connection string.');
  }

  const parsed = parseDatabaseUrl(process.env.DATABASE_URL);
  const limit = parsed?.searchParams.get('connection_limit');
  if (limit !== null && Number(limit) > 50) {
    throw new Error(
      'DATABASE_URL connection_limit must not exceed 50 per API instance. Scale horizontally instead.',
    );
  }
}

export function buildPooledDatabaseUrl(baseUrl: string, connectionLimit = 10): string {
  const parsed = parseDatabaseUrl(baseUrl);
  if (!parsed) return baseUrl;
  if (!parsed.searchParams.has('connection_limit')) {
    parsed.searchParams.set('connection_limit', String(connectionLimit));
  }
  if (!parsed.searchParams.has('pool_timeout')) {
    parsed.searchParams.set('pool_timeout', '20');
  }
  if (!parsed.searchParams.has('connect_timeout')) {
    parsed.searchParams.set('connect_timeout', '10');
  }
  return parsed.toString();
}
