import { Logger } from '@nestjs/common';

/** MetaAccount row primary key (Prisma UUID). */
const META_ACCOUNT_DB_ID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isMetaAccountDbUuid(value: string | null | undefined): value is string {
  return Boolean(value && META_ACCOUNT_DB_ID_RE.test(value));
}

/**
 * Validates optional metaAccountId query/body values.
 * Logs and returns undefined when a display name or Meta numeric id was sent by mistake.
 */
export function parseOptionalMetaAccountDbId(
  value: string | undefined,
  logger?: Logger,
  context?: string,
): string | undefined {
  if (!value?.trim()) return undefined;
  const trimmed = value.trim();
  if (isMetaAccountDbUuid(trimmed)) return trimmed;
  logger?.warn(
    { received: trimmed, context: context ?? 'metaAccountId' },
    'Invalid MetaAccount database UUID — expected id from GET /meta/accounts, not accountName or act_* id',
  );
  return undefined;
}

/** Normalize Meta ad account id to numeric string without act_ prefix. */
export function normalizeMetaAdAccountId(id: string): string {
  return id.replace(/^act_/i, '').trim();
}

export function formatMetaAdAccountId(id: string): string {
  const normalized = normalizeMetaAdAccountId(id);
  return normalized ? `act_${normalized}` : id;
}

/** Extract act_{id} from Graph API path segments. */
export function extractMetaAccountIdFromPath(path: string): string | undefined {
  const match = path.match(/(?:^|\/)act_(\d+)(?:\/|$)/i);
  return match ? match[1] : undefined;
}

/** Platform-scoped limiter for auth, pages, and other non-ad-account Graph calls. */
export const META_PLATFORM_RATE_LIMIT_KEY = '_platform';
