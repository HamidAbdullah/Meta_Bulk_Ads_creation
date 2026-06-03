import { FirebaseError } from 'firebase/app';

const INVALID_SCOPE_PATTERN = /invalid scopes?:?\s*([^.]*)/i;

export function extractInvalidScopes(message: string): string | null {
  const match = message.match(INVALID_SCOPE_PATTERN);
  return match?.[1]?.trim() || null;
}

export function isInvalidScopeError(error: unknown): boolean {
  const msg =
    error instanceof FirebaseError
      ? error.message
      : error instanceof Error
        ? error.message
        : '';
  return INVALID_SCOPE_PATTERN.test(msg);
}
