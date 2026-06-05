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
  return process.env.META_ALLOW_SYSTEM_TOKEN === 'true';
};

/** Real Meta API when MOCK_META=false (even in LOCAL_DEV) or Meta credentials are configured */
export const isMockMeta = (): boolean => {
  if (process.env.MOCK_META === 'false' || process.env.MOCK_META === '0') return false;
  if (process.env.MOCK_META === 'true' || process.env.MOCK_META === '1') return true;
  if (process.env.META_SYSTEM_USER_ACCESS_TOKEN?.trim()) return false;
  if (process.env.META_APP_ID?.trim()) return false;
  return isLocalDev();
};
