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
  if (
    lower.includes('appsecret_proof') ||
    lower.includes('invalid client') ||
    lower.includes('app_id in the input_token did not match the viewing app') ||
    lower.includes('input_token did not match the viewing app')
  ) {
    return {
      code: META_AUTH_ERROR_CODES.APP_CREDENTIALS_MISMATCH,
      title: 'Meta app mismatch',
      message:
        'This Facebook access token was generated for a different Meta app than the one configured on the server.',
      fix: 'Generate the token from the same Meta app configured in META_APP_ID / META_APP_SECRET.',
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

  if (lower.includes('cannot call api for app')) {
    return {
      code: META_AUTH_ERROR_CODES.APP_CREDENTIALS_MISMATCH,
      title: 'Meta app mismatch',
      message:
        'Your Facebook login app does not match the Meta App ID configured on the server.',
      fix:
        'Set META_APP_ID and META_APP_SECRET in .env to the same Meta app used in Firebase Authentication → Facebook, then reconnect Facebook.',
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
      fix: `Reconnect Facebook and accept all requested permissions: ${META_LOGIN_REQUIRED_SCOPES.join(', ')}.`,
    };
  }
  return null;
}

/**
 * Scopes requested in the Facebook Login popup (Firebase addScope / Login for Business config).
 * Keep this list aligned with permissions enabled on your Meta app.
 *
 * instagram_basic is validated after login but not requested in the popup — it often breaks
 * Firebase sign-in unless Instagram is fully configured on the Meta app.
 */
export const META_FACEBOOK_POPUP_SCOPES = [
  'pages_show_list',
  'pages_read_engagement',
  'read_insights',
  'business_management',
  'ads_read',
  'ads_management',
] as const;

/** Requested after login; sync warns if missing but login is not blocked */
export const META_LOGIN_OPTIONAL_SCOPES = ['instagram_basic'] as const;

/**
 * Full scope set validated after login and shown in Meta App Review.
 *
 * pages_show_list — list Facebook Pages via /me/accounts.
 * pages_read_engagement — Meta dependency for ads_management; Page node reads (IG linkage).
 * read_insights — Page Insights API (GET /{page-id}/insights) for dashboard engagement metrics.
 * business_management — Business Managers, owned/client ad accounts.
 * ads_read — list ad accounts, read creatives/pixels.
 * ads_management — create campaigns, ad sets, ads, and creatives.
 * instagram_basic — linked Instagram Business account id/username from Page (optional at login).
 */
export const META_LOGIN_REQUIRED_SCOPES = [
  ...META_FACEBOOK_POPUP_SCOPES,
  ...META_LOGIN_OPTIONAL_SCOPES,
] as const;

export function missingMetaLoginScopes(granted: string[] | undefined): string[] {
  if (!granted?.length) return [...META_FACEBOOK_POPUP_SCOPES];
  return META_FACEBOOK_POPUP_SCOPES.filter((s) => !granted.includes(s));
}

export function missingOptionalMetaLoginScopes(granted: string[] | undefined): string[] {
  if (!granted?.length) return [...META_LOGIN_OPTIONAL_SCOPES];
  return META_LOGIN_OPTIONAL_SCOPES.filter((s) => !granted.includes(s));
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
      `Required Facebook permissions were not granted. ${META_LOGIN_REQUIRED_SCOPES.join(', ')} are all needed.`,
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
