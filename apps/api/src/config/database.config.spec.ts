import {
  assertPostgresDatabaseUrl,
  assertProductionDatabaseConfig,
  buildPooledDatabaseUrl,
  isPostgresUrl,
  isSqliteUrl,
} from './database.config';

describe('database.config', () => {
  const env = process.env;

  beforeEach(() => {
    process.env = { ...env };
  });

  afterAll(() => {
    process.env = env;
  });

  describe('isSqliteUrl', () => {
    it('detects file-based SQLite URLs', () => {
      expect(isSqliteUrl('file:./prisma/dev.db')).toBe(true);
      expect(isSqliteUrl('sqlite:///tmp/test.db')).toBe(true);
    });

    it('returns false for PostgreSQL URLs', () => {
      expect(isSqliteUrl('postgresql://user:pass@localhost:5432/db')).toBe(false);
    });
  });

  describe('isPostgresUrl', () => {
    it('accepts postgresql and postgres schemes', () => {
      expect(isPostgresUrl('postgresql://bulkads:bulkads@localhost:5432/bulkads')).toBe(true);
      expect(isPostgresUrl('postgres://bulkads:bulkads@localhost:5432/bulkads')).toBe(true);
    });
  });

  describe('assertPostgresDatabaseUrl', () => {
    it('throws when DATABASE_URL is missing', () => {
      delete process.env.DATABASE_URL;
      expect(() => assertPostgresDatabaseUrl()).toThrow(/DATABASE_URL is required/);
    });

    it('rejects SQLite URLs', () => {
      process.env.DATABASE_URL = 'file:./prisma/dev.db';
      expect(() => assertPostgresDatabaseUrl()).toThrow(/SQLite is not supported/);
    });

    it('accepts PostgreSQL URLs', () => {
      process.env.DATABASE_URL = 'postgresql://bulkads:bulkads@localhost:5432/bulkads';
      expect(() => assertPostgresDatabaseUrl()).not.toThrow();
    });
  });

  describe('assertProductionDatabaseConfig', () => {
    it('requires DIRECT_DATABASE_URL in production', () => {
      process.env.NODE_ENV = 'production';
      process.env.DATABASE_URL = 'postgresql://bulkads:bulkads@localhost:5432/bulkads';
      delete process.env.DIRECT_DATABASE_URL;
      expect(() => assertProductionDatabaseConfig()).toThrow(/DIRECT_DATABASE_URL/);
    });

    it('passes with direct URL configured', () => {
      process.env.NODE_ENV = 'production';
      process.env.DATABASE_URL =
        'postgresql://bulkads:bulkads@localhost:5432/bulkads?connection_limit=10';
      process.env.DIRECT_DATABASE_URL = 'postgresql://bulkads:bulkads@localhost:5432/bulkads';
      expect(() => assertProductionDatabaseConfig()).not.toThrow();
    });
  });

  describe('buildPooledDatabaseUrl', () => {
    it('adds pool parameters when missing', () => {
      const url = buildPooledDatabaseUrl('postgresql://bulkads:bulkads@localhost:5432/bulkads');
      expect(url).toContain('connection_limit=10');
      expect(url).toContain('pool_timeout=20');
      expect(url).toContain('connect_timeout=10');
    });
  });
});
