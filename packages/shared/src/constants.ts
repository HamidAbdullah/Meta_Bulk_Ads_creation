export const CREATIVE_FOLDERS = {
  SQUARE: '1080X1080',
  STORY: '1080X1920',
  LANDSCAPE: '1200X628',
} as const;

export const REQUIRED_FOLDERS = Object.values(CREATIVE_FOLDERS);

/**
 * Canonical placement folder keys plus friendly aliases.
 * Size names and human names both resolve to the same placement slot.
 * Same aliases apply to image and video uploads.
 */
export const FOLDER_ALIASES: Record<string, (typeof CREATIVE_FOLDERS)[keyof typeof CREATIVE_FOLDERS]> = {
  '1080X1080': CREATIVE_FOLDERS.SQUARE,
  '1080X1920': CREATIVE_FOLDERS.STORY,
  '1200X628': CREATIVE_FOLDERS.LANDSCAPE,
  SQUARE: CREATIVE_FOLDERS.SQUARE,
  VERTICAL: CREATIVE_FOLDERS.STORY,
  STORY: CREATIVE_FOLDERS.STORY,
  HORIZONTAL: CREATIVE_FOLDERS.LANDSCAPE,
  LANDSCAPE: CREATIVE_FOLDERS.LANDSCAPE,
};

/** Display hints for upload UI (size name or placement name). */
export const FOLDER_NAME_HINTS: Record<
  (typeof CREATIVE_FOLDERS)[keyof typeof CREATIVE_FOLDERS],
  readonly string[]
> = {
  [CREATIVE_FOLDERS.SQUARE]: ['1080X1080', 'square'],
  [CREATIVE_FOLDERS.STORY]: ['1080X1920', 'vertical', 'story'],
  [CREATIVE_FOLDERS.LANDSCAPE]: ['1200X628', 'horizontal', 'landscape'],
};

export const MEDIA_TYPES = {
  IMAGE: 'IMAGE',
  VIDEO: 'VIDEO',
} as const;

export type MediaTypeKey = (typeof MEDIA_TYPES)[keyof typeof MEDIA_TYPES];

export const IMAGE_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp'] as const;
export const VIDEO_EXTENSIONS = ['.mp4', '.mov', '.webm'] as const;

/** Per-file and per-request upload caps (disk-streamed; not held in RAM). */
export const UPLOAD_LIMITS = {
  IMAGE: {
    maxFileBytes: 100 * 1024 * 1024, // 100 MB
    maxFiles: 50_000,
    label: '100 MB',
  },
  VIDEO: {
    maxFileBytes: 2 * 1024 * 1024 * 1024, // 2 GB
    maxFiles: 10_000,
    label: '2 GB',
  },
  /** Absolute Multer ceiling (covers videos). Media-type checks enforce lower image caps. */
  ABSOLUTE_MAX_FILE_BYTES: 2 * 1024 * 1024 * 1024,
  ABSOLUTE_MAX_FILES: 50_000,
  /** Multipart text fields (e.g. relativePaths) */
  FIELD_SIZE_BYTES: 64 * 1024 * 1024,
} as const;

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
  /** Validation passed with placement fallbacks or other soft warnings. */
  VALID_WITH_WARNINGS: 'VALID_WITH_WARNINGS',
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
  /** Platform-level operator — manage users/system, NOT tenant data */
  SUPER_ADMIN: 'SUPER_ADMIN',
  /** Default platform role — permissions come from organization membership */
  USER: 'USER',
  /** @deprecated use SUPER_ADMIN */
  ADMIN: 'ADMIN',
  MANAGER: 'MANAGER',
  OPERATOR: 'OPERATOR',
  VIEWER: 'VIEWER',
} as const;

export const ORG_ROLES = {
  OWNER: 'OWNER',
  ADMIN: 'ADMIN',
  MEMBER: 'MEMBER',
  VIEWER: 'VIEWER',
} as const;

export type OrgRoleName = (typeof ORG_ROLES)[keyof typeof ORG_ROLES];

export const PLATFORM_PERMISSIONS = {
  USERS_READ: 'platform:users:read',
  USERS_WRITE: 'platform:users:write',
  ROLES_MANAGE: 'platform:roles:manage',
  LOGS_READ: 'platform:logs:read',
  SYSTEM_SETTINGS: 'platform:settings:write',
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

/** Organization-scoped permissions by membership role */
export const ORG_ROLE_PERMISSIONS: Record<OrgRoleName, string[]> = {
  [ORG_ROLES.OWNER]: Object.values(PERMISSIONS),
  [ORG_ROLES.ADMIN]: [
    PERMISSIONS.JOBS_READ,
    PERMISSIONS.JOBS_WRITE,
    PERMISSIONS.JOBS_CANCEL,
    PERMISSIONS.JOBS_RETRY,
    PERMISSIONS.META_CONNECT,
    PERMISSIONS.SETTINGS_READ,
    PERMISSIONS.SETTINGS_WRITE,
    PERMISSIONS.LOGS_READ,
    PERMISSIONS.METRICS_READ,
    PERMISSIONS.USERS_READ,
  ],
  [ORG_ROLES.MEMBER]: [
    PERMISSIONS.JOBS_READ,
    PERMISSIONS.JOBS_WRITE,
    PERMISSIONS.JOBS_RETRY,
    PERMISSIONS.META_CONNECT,
    PERMISSIONS.METRICS_READ,
  ],
  [ORG_ROLES.VIEWER]: [PERMISSIONS.JOBS_READ, PERMISSIONS.METRICS_READ],
};

export const ROLE_PERMISSIONS: Record<string, string[]> = {
  [ROLES.SUPER_ADMIN]: Object.values(PLATFORM_PERMISSIONS),
  [ROLES.USER]: [],
  [ROLES.ADMIN]: Object.values(PLATFORM_PERMISSIONS),
  [ROLES.MANAGER]: ORG_ROLE_PERMISSIONS[ORG_ROLES.ADMIN],
  [ROLES.OPERATOR]: ORG_ROLE_PERMISSIONS[ORG_ROLES.MEMBER],
  [ROLES.VIEWER]: ORG_ROLE_PERMISSIONS[ORG_ROLES.VIEWER],
};

import { META_FACEBOOK_POPUP_SCOPES } from './meta-auth-errors';

/**
 * Full OAuth scope string for server-side OAuth URL builders and debug endpoints.
 * Includes public_profile plus marketing scopes requested at Firebase login popup.
 */
export const META_FACEBOOK_LOGIN_SCOPES = [
  'public_profile',
  ...META_FACEBOOK_POPUP_SCOPES,
] as const;
