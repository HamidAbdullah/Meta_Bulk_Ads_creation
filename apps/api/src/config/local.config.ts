export const isLocalDev = (): boolean =>
  process.env.LOCAL_DEV === 'true' || process.env.LOCAL_DEV === '1';

export const isSyncQueue = (): boolean =>
  isLocalDev() || process.env.SYNC_QUEUE === 'true' || process.env.SYNC_QUEUE === '1';

/**
 * System user token bypasses per-user Facebook OAuth — opt-in only.
 * Set META_ALLOW_SYSTEM_TOKEN=true when intentionally using META_SYSTEM_USER_ACCESS_TOKEN.
 * Per-user Facebook login works without this flag (default for SaaS).
 */
export const isSystemTokenModeAllowed = (): boolean => {
  const token = process.env.META_SYSTEM_USER_ACCESS_TOKEN?.trim();
  if (!token) return false;
  if (process.env.NODE_ENV === 'production') {
    return false;
  }
  return process.env.META_ALLOW_SYSTEM_TOKEN === 'true';
};

/** Throws in production if system token mode is explicitly enabled */
export const assertSystemTokenNotAllowedInProduction = (): void => {
  if (process.env.NODE_ENV !== 'production') return;
  if (process.env.META_ALLOW_SYSTEM_TOKEN === 'true') {
    throw new Error(
      'META_ALLOW_SYSTEM_TOKEN is disabled in production. Each organization must use its own Facebook OAuth tokens.',
    );
  }
};

/** Fail fast in production when required secrets are missing or weak */
export const assertProductionSecrets = (): void => {
  if (process.env.NODE_ENV !== 'production') return;

  const jwtSecret = process.env.JWT_SECRET?.trim();
  if (!jwtSecret || jwtSecret.length < 32 || jwtSecret === 'change-me-in-production') {
    throw new Error(
      'JWT_SECRET must be set to a random string of at least 32 characters in production.',
    );
  }

  const encryptionKey = process.env.TOKEN_ENCRYPTION_KEY?.trim();
  if (!encryptionKey || encryptionKey.length < 32) {
    throw new Error(
      'TOKEN_ENCRYPTION_KEY must be set to at least 32 characters in production. Do not fall back to JWT_SECRET.',
    );
  }
};

/** Real Meta API when MOCK_META=false (even in LOCAL_DEV) or Meta credentials are configured */
export const isMockMeta = (): boolean => {
  if (process.env.MOCK_META === 'false' || process.env.MOCK_META === '0') return false;
  if (process.env.MOCK_META === 'true' || process.env.MOCK_META === '1') return true;
  if (process.env.META_SYSTEM_USER_ACCESS_TOKEN?.trim()) return false;
  if (process.env.META_APP_ID?.trim()) return false;
  return isLocalDev();
};
