/** User-facing Meta / Facebook connection errors (BYOT token paste & asset discovery) */
export const META_AUTH_ERROR_CODES = {
  NO_AD_ACCOUNTS: 'NO_AD_ACCOUNTS',
  NO_BUSINESS_ACCESS: 'NO_BUSINESS_ACCESS',
  NO_PAGE_FOUND: 'NO_PAGE_FOUND',
  NO_INSTAGRAM: 'NO_INSTAGRAM',
  PERMISSION_MISSING: 'PERMISSION_MISSING',
  TOKEN_EXPIRED: 'TOKEN_EXPIRED',
  TOKEN_INVALID: 'TOKEN_INVALID',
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

/** Hard-required scopes for pasted User access tokens (BYOT). */
export const META_BYOT_REQUIRED_SCOPES = [
  'pages_show_list',
  'ads_read',
  'ads_management',
] as const;

/** Recommended scopes — sync warns but connect is not blocked. */
export const META_BYOT_RECOMMENDED_SCOPES = [
  'pages_read_engagement',
  'read_insights',
  'business_management',
  'pages_manage_ads',
] as const;

export const META_BYOT_OPTIONAL_SCOPES = ['instagram_basic'] as const;

export const META_FACEBOOK_POPUP_SCOPES = [
  ...META_BYOT_REQUIRED_SCOPES,
  ...META_BYOT_RECOMMENDED_SCOPES,
] as const;

export const META_LOGIN_OPTIONAL_SCOPES = [...META_BYOT_OPTIONAL_SCOPES] as const;

export const META_LOGIN_REQUIRED_SCOPES = [
  ...META_FACEBOOK_POPUP_SCOPES,
  ...META_LOGIN_OPTIONAL_SCOPES,
] as const;

export function missingMetaLoginScopes(granted: string[] | undefined): string[] {
  if (!granted?.length) return [...META_BYOT_REQUIRED_SCOPES];
  return META_BYOT_REQUIRED_SCOPES.filter((s) => !granted.includes(s));
}

export function missingOptionalMetaLoginScopes(granted: string[] | undefined): string[] {
  if (!granted?.length) return [...META_BYOT_OPTIONAL_SCOPES];
  return META_BYOT_OPTIONAL_SCOPES.filter((s) => !granted.includes(s));
}

export function missingRecommendedMetaScopes(granted: string[] | undefined): string[] {
  if (!granted?.length) return [...META_BYOT_RECOMMENDED_SCOPES];
  return META_BYOT_RECOMMENDED_SCOPES.filter((s) => !granted.includes(s));
}

export function metaAuthMessageFromGraph(raw: string): MetaAuthUserMessage | null {
  const lower = raw.toLowerCase();

  if (lower.includes('expired') || lower.includes('session has expired')) {
    return {
      code: META_AUTH_ERROR_CODES.TOKEN_EXPIRED,
      title: 'Token expired',
      message: 'Your Meta user access token has expired.',
      fix: 'Generate a new token in Graph API Explorer and paste it under Meta Assets → Connect.',
    };
  }

  if (
    lower.includes('invalid oauth') ||
    lower.includes('invalid access token') ||
    lower.includes('malformed access token')
  ) {
    return {
      code: META_AUTH_ERROR_CODES.TOKEN_INVALID,
      title: 'Invalid token',
      message: 'Meta rejected this access token.',
      fix: 'Copy a fresh User access token from Graph API Explorer with ads_management and pages_show_list.',
    };
  }

  if (lower.includes('instagram account') || lower.includes('represent your business on instagram')) {
    return {
      code: META_AUTH_ERROR_CODES.NO_INSTAGRAM,
      title: 'Instagram account required',
      message: 'This ad format requires an Instagram Business account linked to your Facebook Page.',
      fix: 'Link Instagram in Meta Business Settings, or set META_CREATIVE_PLACEMENT_MODE=facebook_only for Facebook-only ads.',
    };
  }

  if (lower.includes('no pages') || (lower.includes('page') && lower.includes('not found'))) {
    return {
      code: META_AUTH_ERROR_CODES.NO_PAGE_FOUND,
      title: 'No Facebook Page found',
      message: 'No Facebook Page is visible to this token.',
      fix: 'Grant pages_show_list and ensure the token user manages at least one Page.',
    };
  }

  const isMissingPermission =
    lower.includes('(#100)') ||
    lower.includes('missing permission') ||
    lower.includes('(#200)') ||
    lower.includes('permission(s) must be granted') ||
    lower.includes('requires extended permission') ||
    (lower.includes('permission') &&
      (lower.includes('denied') ||
        lower.includes('not granted') ||
        lower.includes('required')));

  if (isMissingPermission) {
    const missingScope = META_BYOT_REQUIRED_SCOPES.find((s) => lower.includes(s.replace(/_/g, ' ')) || lower.includes(s));
    return {
      code: META_AUTH_ERROR_CODES.PERMISSION_MISSING,
      title: 'Permission missing',
      message: missingScope
        ? `Missing required permission: ${missingScope}.`
        : 'Your token is missing required Meta permissions.',
      fix: `Regenerate the token with: ${META_BYOT_REQUIRED_SCOPES.join(', ')}.`,
    };
  }

  return null;
}

export const META_AUTH_MESSAGES: Record<MetaAuthErrorCode, MetaAuthUserMessage> = {
  [META_AUTH_ERROR_CODES.NO_AD_ACCOUNTS]: {
    code: META_AUTH_ERROR_CODES.NO_AD_ACCOUNTS,
    title: 'No ad accounts found',
    message: 'This token cannot see any ad accounts.',
    fix: 'Use a token from a user with ad account access in Business Manager, and include ads_read permission.',
  },
  [META_AUTH_ERROR_CODES.NO_BUSINESS_ACCESS]: {
    code: META_AUTH_ERROR_CODES.NO_BUSINESS_ACCESS,
    title: 'No Business Manager access',
    message: 'Business Managers could not be loaded for this token.',
    fix: 'Add business_management permission or assign the user in Meta Business Manager.',
  },
  [META_AUTH_ERROR_CODES.NO_PAGE_FOUND]: {
    code: META_AUTH_ERROR_CODES.NO_PAGE_FOUND,
    title: 'No Facebook Page found',
    message: 'No Facebook Page is available for this token.',
    fix: 'Grant pages_show_list and select a Page on Meta Assets after connecting.',
  },
  [META_AUTH_ERROR_CODES.NO_INSTAGRAM]: {
    code: META_AUTH_ERROR_CODES.NO_INSTAGRAM,
    title: 'No Instagram account connected',
    message: 'An Instagram Business account is required for this action.',
    fix: 'Link Instagram to your Facebook Page in Meta Business Settings.',
  },
  [META_AUTH_ERROR_CODES.PERMISSION_MISSING]: {
    code: META_AUTH_ERROR_CODES.PERMISSION_MISSING,
    title: 'Permission missing',
    message: `Required permissions: ${META_BYOT_REQUIRED_SCOPES.join(', ')}.`,
    fix: 'Regenerate your User access token with all required scopes in Graph API Explorer.',
  },
  [META_AUTH_ERROR_CODES.TOKEN_EXPIRED]: {
    code: META_AUTH_ERROR_CODES.TOKEN_EXPIRED,
    title: 'Token expired',
    message: 'Your Meta access token has expired.',
    fix: 'Paste a new User access token under Meta Assets.',
  },
  [META_AUTH_ERROR_CODES.TOKEN_INVALID]: {
    code: META_AUTH_ERROR_CODES.TOKEN_INVALID,
    title: 'Invalid token',
    message: 'Meta rejected the access token.',
    fix: 'Paste a valid User access token from Graph API Explorer.',
  },
  [META_AUTH_ERROR_CODES.ACCOUNT_NOT_AUTHORIZED]: {
    code: META_AUTH_ERROR_CODES.ACCOUNT_NOT_AUTHORIZED,
    title: 'Ad account not authorized',
    message: 'This ad account is not available to the connected token.',
    fix: 'Pick an ad account the token can access, or request access in Business Manager.',
  },
  [META_AUTH_ERROR_CODES.BUSINESS_MANAGER_REQUIRED]: {
    code: META_AUTH_ERROR_CODES.BUSINESS_MANAGER_REQUIRED,
    title: 'Business Manager required',
    message: 'This operation requires Meta Business Manager access.',
    fix: 'Use a Business Manager admin token or request access from your client.',
  },
  [META_AUTH_ERROR_CODES.SYNC_FAILED]: {
    code: META_AUTH_ERROR_CODES.SYNC_FAILED,
    title: 'Could not sync Meta assets',
    message: 'Ad accounts, pages, or businesses could not be loaded.',
    fix: 'Check token permissions and try connecting again.',
  },
};
