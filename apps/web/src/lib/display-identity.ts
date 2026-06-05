import type { AuthUser, FacebookSession } from '@/stores/auth-store';

/** Prefer Facebook identity when the app user still has a dev/seed email. */
export function getDisplayEmail(
  user: AuthUser | null | undefined,
  facebook: FacebookSession | null | undefined,
): string | undefined {
  if (facebook?.email && isPlaceholderAppEmail(user?.email)) {
    return facebook.email;
  }
  return facebook?.email ?? user?.email;
}

export function getDisplayName(
  user: AuthUser | null | undefined,
  facebook: FacebookSession | null | undefined,
): string | undefined {
  return facebook?.name ?? user?.email?.split('@')[0];
}

function isPlaceholderAppEmail(email?: string): boolean {
  if (!email) return false;
  return email.endsWith('@bulkads.local') || email.startsWith('fb_');
}
