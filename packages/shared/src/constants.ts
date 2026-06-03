export const CREATIVE_FOLDERS = {
  SQUARE: '1080X1080',
  STORY: '1080X1920',
  LANDSCAPE: '1200X628',
} as const;

export const REQUIRED_FOLDERS = Object.values(CREATIVE_FOLDERS);

export const MEDIA_TYPES = {
  IMAGE: 'IMAGE',
  VIDEO: 'VIDEO',
} as const;

export const IMAGE_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp'] as const;

export const QUEUE_NAMES = {
  VALIDATION: 'validation',
  ASSET_UPLOAD: 'asset-upload',
  CREATIVE: 'creative',
  AD_CREATION: 'ad-creation',
  PUBLISH: 'publish',
  RETRY: 'retry',
  DEAD_LETTER: 'dead-letter',
} as const;

export const JOB_STATUS = {
  PENDING: 'PENDING',
  VALIDATING: 'VALIDATING',
  VALIDATION_FAILED: 'VALIDATION_FAILED',
  QUEUED: 'QUEUED',
  PROCESSING: 'PROCESSING',
  COMPLETED: 'COMPLETED',
  PARTIALLY_FAILED: 'PARTIALLY_FAILED',
  FAILED: 'FAILED',
  CANCELLED: 'CANCELLED',
} as const;

export const ERROR_CATEGORIES = {
  META_API: 'META_API',
  RATE_LIMIT: 'RATE_LIMIT',
  NETWORK: 'NETWORK',
  ASSET_UPLOAD: 'ASSET_UPLOAD',
  CREATIVE_CREATION: 'CREATIVE_CREATION',
  AD_CREATION: 'AD_CREATION',
  VALIDATION: 'VALIDATION',
  UNKNOWN: 'UNKNOWN',
} as const;

export const ROLES = {
  ADMIN: 'ADMIN',
  MANAGER: 'MANAGER',
  OPERATOR: 'OPERATOR',
  VIEWER: 'VIEWER',
} as const;

export const PERMISSIONS = {
  JOBS_READ: 'jobs:read',
  JOBS_WRITE: 'jobs:write',
  JOBS_CANCEL: 'jobs:cancel',
  JOBS_RETRY: 'jobs:retry',
  USERS_READ: 'users:read',
  USERS_WRITE: 'users:write',
  ROLES_MANAGE: 'roles:manage',
  META_CONNECT: 'meta:connect',
  SETTINGS_READ: 'settings:read',
  SETTINGS_WRITE: 'settings:write',
  LOGS_READ: 'logs:read',
  METRICS_READ: 'metrics:read',
} as const;

export const ROLE_PERMISSIONS: Record<string, string[]> = {
  [ROLES.ADMIN]: Object.values(PERMISSIONS),
  [ROLES.MANAGER]: [
    PERMISSIONS.JOBS_READ,
    PERMISSIONS.JOBS_WRITE,
    PERMISSIONS.JOBS_CANCEL,
    PERMISSIONS.JOBS_RETRY,
    PERMISSIONS.META_CONNECT,
    PERMISSIONS.SETTINGS_READ,
    PERMISSIONS.LOGS_READ,
    PERMISSIONS.METRICS_READ,
  ],
  [ROLES.OPERATOR]: [
    PERMISSIONS.JOBS_READ,
    PERMISSIONS.JOBS_WRITE,
    PERMISSIONS.JOBS_RETRY,
    PERMISSIONS.META_CONNECT,
    PERMISSIONS.METRICS_READ,
  ],
  [ROLES.VIEWER]: [PERMISSIONS.JOBS_READ, PERMISSIONS.METRICS_READ],
};

/**
 * Marketing API scopes for future use (server-side or post-login re-auth).
 * Do NOT pass these to Firebase FacebookAuthProvider.addScope() until Meta App Review approves them.
 * Firebase login uses default scopes only (see apps/web/src/lib/firebase/facebook-auth.ts).
 */
export const META_FACEBOOK_LOGIN_SCOPES = [
  'public_profile',
  'ads_management',
  'ads_read',
  'business_management',
  'pages_show_list',
  'pages_read_engagement',
] as const;
