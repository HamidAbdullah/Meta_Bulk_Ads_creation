import { assertProductionSecrets, isMockMeta } from './local.config';

describe('assertProductionSecrets', () => {
  const env = process.env;

  beforeEach(() => {
    process.env = { ...env };
  });

  afterAll(() => {
    process.env = env;
  });

  it('does nothing outside production', () => {
    process.env.NODE_ENV = 'development';
    delete process.env.JWT_SECRET;
    delete process.env.TOKEN_ENCRYPTION_KEY;
    expect(() => assertProductionSecrets()).not.toThrow();
  });

  it('throws when JWT_SECRET is missing in production', () => {
    process.env.NODE_ENV = 'production';
    delete process.env.JWT_SECRET;
    process.env.TOKEN_ENCRYPTION_KEY = 'a'.repeat(32);
    expect(() => assertProductionSecrets()).toThrow(/JWT_SECRET/);
  });

  it('throws when TOKEN_ENCRYPTION_KEY is missing in production', () => {
    process.env.NODE_ENV = 'production';
    process.env.JWT_SECRET = 'a'.repeat(32);
    delete process.env.TOKEN_ENCRYPTION_KEY;
    expect(() => assertProductionSecrets()).toThrow(/TOKEN_ENCRYPTION_KEY/);
  });

  it('passes when both secrets are configured', () => {
    process.env.NODE_ENV = 'production';
    process.env.JWT_SECRET = 'a'.repeat(32);
    process.env.TOKEN_ENCRYPTION_KEY = 'b'.repeat(32);
    expect(() => assertProductionSecrets()).not.toThrow();
  });

  it('does not allow implicit mock mode in production', () => {
    process.env.NODE_ENV = 'production';
    process.env.MOCK_META = 'true';
    expect(isMockMeta()).toBe(true);
    process.env.MOCK_META = 'false';
    expect(isMockMeta()).toBe(false);
  });

  it('requires explicit opt-in for a system token outside production', () => {
    process.env.NODE_ENV = 'development';
    process.env.META_SYSTEM_USER_ACCESS_TOKEN = 'token';
    process.env.META_ALLOW_SYSTEM_TOKEN = 'false';
    expect(isMockMeta()).toBe(false);
    process.env.META_ALLOW_SYSTEM_TOKEN = 'true';
    expect(isMockMeta()).toBe(false);
  });
});
