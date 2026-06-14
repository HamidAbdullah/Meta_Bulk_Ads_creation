/** User-facing Meta / Facebook connection errors (login & asset discovery) */
export const META_AUTH_ERROR_CODES = {
  NO_AD_ACCOUNTS: 'NO_AD_ACCOUNTS',
  NO_BUSINESS_ACCESS: 'NO_BUSINESS_ACCESS',
  PERMISSION_MISSING: 'PERMISSION_MISSING',
  TOKEN_EXPIRED: 'TOKEN_EXPIRED',
  TOKEN_INVALID: 'TOKEN_INVALID',
  APP_CREDENTIALS_MISMATCH: 'APP_CREDENTIALS_MISMATCH',
  ACCOUNT_NOT_AUTHORIZED: 'ACCOUNT_NOT_AUTHORIZED',
  BUSINESS_MANAGER_REQUIRED: 'BUSINESS_MANAGER_REQUIRED',
  SYNC_FAILED: 'SYNC_FAILED',
} as const;

export type MetaAuthErrorCode = (typeof META_AUTH_ERROR_CODES)[keyof typeof META_AUTH_ERROR_CODES];

export interface MetaAuthUserMessage {
  code: MetaAuthErrorCode;
  title: string;
  message: string;
  fix?: string;
}

export function metaAuthMessageFromGraph(raw: string): MetaAuthUserMessage | null {
  const lower = raw.toLowerCase();
  if (lower.includes('appsecret_proof') || lower.includes('invalid client')) {
    return {
      code: META_AUTH_ERROR_CODES.APP_CREDENTIALS_MISMATCH,
      title: 'Meta app configuration mismatch',
      message:
        'Your Meta App Secret does not match the app used for Facebook login. Any Facebook user can sign in once this is fixed.',
      fix: 'In Meta → Settings → Basic, copy App ID and App Secret into .env (META_APP_ID, META_APP_SECRET) and Firebase Authentication → Facebook (same values).',
    };
  }
  if (lower.includes('expired') || lower.includes('session has expired')) {
    return {
      code: META_AUTH_ERROR_CODES.TOKEN_EXPIRED,
      title: 'Session expired',
      message: 'Your Facebook access token has expired.',
      fix: 'Click Continue with Facebook again to refresh your connection.',
    };
  }

  // (#100) Missing Permission — token lacks a required OAuth scope
  // (#200) Permissions error — user has not granted access to a resource
  const isMissingPermission =
    lower.includes('(#100)') ||
    lower.includes('missing permission') ||
    lower.includes('(#200)') ||
    lower.includes('permission(s) must be granted') ||
    lower.includes('requires extended permission') ||
    lower.includes('ads_management') ||
    (lower.includes('ads_read') && lower.includes('permission')) ||
    (lower.includes('permission') &&
      (lower.includes('denied') ||
        lower.includes('not granted') ||
        lower.includes('required')));

  if (isMissingPermission) {
    return {
      code: META_AUTH_ERROR_CODES.PERMISSION_MISSING,
      title: 'Permission missing',
      message:
        'Your Facebook account has not granted the required permissions for ads and pages.',
      fix: 'Reconnect Facebook and accept all requested permissions: pages_show_list, business_management, ads_read, and ads_management.',
    };
  }
  return null;
}

/**
 * Scopes required for full ad account / page / campaign sync after Facebook login.
 *
 * ads_management — create/read campaigns, ad sets, ads; required by Meta Marketing API
 *                  endpoints like /{account}/campaigns, /{account}/adsets.
 *                  Error without it: (#100) Missing Permission.
 * ads_read       — list ad accounts via /me/adaccounts.
 * business_management — access Business Managers, owned/client ad accounts.
 * pages_show_list — list Facebook Pages.
 */
export const META_LOGIN_REQUIRED_SCOPES = [
  'pages_show_list',
  'business_management',
  'ads_read',
  'ads_management',
] as const;

export function missingMetaLoginScopes(granted: string[] | undefined): string[] {
  if (!granted?.length) return [...META_LOGIN_REQUIRED_SCOPES];
  return META_LOGIN_REQUIRED_SCOPES.filter((s) => !granted.includes(s));
}

export const META_AUTH_MESSAGES: Record<MetaAuthErrorCode, MetaAuthUserMessage> = {
  [META_AUTH_ERROR_CODES.NO_AD_ACCOUNTS]: {
    code: META_AUTH_ERROR_CODES.NO_AD_ACCOUNTS,
    title: 'No ad accounts found',
    message:
      'This Facebook user has no ad accounts visible to the app. Agency, business, or personal ad access may be required.',
    fix: 'In Meta Business Manager, assign ad account access to this user, or connect with a User access token that has ads_read.',
  },
  [META_AUTH_ERROR_CODES.NO_BUSINESS_ACCESS]: {
    code: META_AUTH_ERROR_CODES.NO_BUSINESS_ACCESS,
    title: 'No Meta Business access',
    message: 'We could not access Meta Business assets for this Facebook account.',
    fix: 'Ensure the user is added to a Business Manager with ad account access.',
  },
  [META_AUTH_ERROR_CODES.PERMISSION_MISSING]: {
    code: META_AUTH_ERROR_CODES.PERMISSION_MISSING,
    title: 'Permission missing',
    message:
      'Required Facebook permissions were not granted. ads_management, ads_read, business_management, and pages_show_list are all needed.',
    fix: 'Disconnect Facebook and reconnect, approving all requested permissions. If the app is in Meta development mode, the Facebook user must be added as a tester or developer in Meta App → Roles.',
  },
  [META_AUTH_ERROR_CODES.TOKEN_EXPIRED]: {
    code: META_AUTH_ERROR_CODES.TOKEN_EXPIRED,
    title: 'Token expired',
    message: 'Your Facebook connection has expired.',
    fix: 'Sign in with Facebook again.',
  },
  [META_AUTH_ERROR_CODES.TOKEN_INVALID]: {
    code: META_AUTH_ERROR_CODES.TOKEN_INVALID,
    title: 'Invalid token',
    message: 'Facebook rejected the access token.',
    fix: 'Sign in with Facebook again.',
  },
  [META_AUTH_ERROR_CODES.APP_CREDENTIALS_MISMATCH]: {
    code: META_AUTH_ERROR_CODES.APP_CREDENTIALS_MISMATCH,
    title: 'App credentials mismatch',
    message: 'Server Meta credentials do not match the Facebook login app.',
    fix: 'Align META_APP_ID / META_APP_SECRET with Firebase Facebook provider.',
  },
  [META_AUTH_ERROR_CODES.ACCOUNT_NOT_AUTHORIZED]: {
    code: META_AUTH_ERROR_CODES.ACCOUNT_NOT_AUTHORIZED,
    title: 'Account not authorized',
    message: 'This ad account is not authorized for your user.',
    fix: 'Select a different ad account or request access in Business Manager.',
  },
  [META_AUTH_ERROR_CODES.BUSINESS_MANAGER_REQUIRED]: {
    code: META_AUTH_ERROR_CODES.BUSINESS_MANAGER_REQUIRED,
    title: 'Business Manager required',
    message: 'Managing these assets requires Meta Business Manager access.',
    fix: 'Use a Business Manager admin account or request access from your client.',
  },
  [META_AUTH_ERROR_CODES.SYNC_FAILED]: {
    code: META_AUTH_ERROR_CODES.SYNC_FAILED,
    title: 'Could not sync Meta assets',
    message: 'Ad accounts, pages, or Instagram could not be loaded from Meta.',
    fix: 'Check Meta app credentials and reconnect Facebook.',
  },
};
