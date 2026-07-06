export interface FriendlyMetaError {
  title: string;
  message: string;
  fix?: string;
  code?: string | number;
  status?: number;
  details?: Record<string, unknown>;
}

const RULES: Array<{
  match: (text: string, subcode?: number) => boolean;
  error: FriendlyMetaError;
}> = [
  {
    match: (t) => isAppCredentialsMismatchText(t),
    error: {
      title: 'Invalid token',
      message: 'Meta rejected this access token.',
      fix: 'Generate a fresh User access token in Graph API Explorer with ads_management and pages_show_list.',
      code: 'TOKEN_INVALID',
      status: 401,
    },
  },
  {
    match: (t, s) => s === 463 || t.toLowerCase().includes('session has expired') || t.toLowerCase().includes('expired'),
    error: {
      title: 'Token expired',
      message: 'Access token expired.',
      fix: 'Generate a new Meta user access token and connect again.',
      code: 'TOKEN_EXPIRED',
      status: 401,
    },
  },
  {
    match: (t, s) =>
      s === 460 ||
      s === 458 ||
      t.toLowerCase().includes('invalid access token') ||
      t.toLowerCase().includes('invalid oauth'),
    error: {
      title: 'Invalid token',
      message: 'Meta rejected the access token.',
      fix: 'Generate a new Meta user access token and connect again.',
      code: 'TOKEN_INVALID',
      status: 401,
    },
  },
  {
    match: (t, s) => s === 1772103 || t.includes('Instagram account is missing'),
    error: {
      title: 'Instagram account required',
      message: 'Link an Instagram Business account to your Facebook Page.',
      fix: 'Set META_INSTAGRAM_USER_ID in .env or connect Instagram in Meta Business Settings.',
      code: 1772103,
    },
  },
  {
    match: (t, s) => s === 1815707 || t.includes('Replies optimisation'),
    error: {
      title: 'Objective mismatch',
      message: 'This ad set uses Messenger/Replies optimization but your ad targets a website.',
      fix: 'Select a Traffic, Sales, or Awareness campaign with Website conversion, or change CTA/URL to Messenger.',
      code: 1815707,
    },
  },
  {
    match: (t) => t.includes('Invalid parameter') && t.includes('optimization'),
    error: {
      title: 'Invalid optimization goal',
      message: 'The ad set optimization does not match your campaign objective or conversion location.',
      fix: 'Re-sync the ad set or create a new ad set with compatible settings in Campaign Builder.',
    },
  },
  {
    match: (t, s) =>
      s === 4834011 || t.includes('is_adset_budget_sharing_enabled'),
    error: {
      title: 'Campaign budget setting required',
      message: 'Meta requires ad set budget sharing to be set when not using campaign budget (ABO).',
      fix: 'Retry — the platform now sends this automatically. If it persists, choose CBO or contact support.',
      code: 4834011,
    },
  },
  {
    match: (t, s) =>
      s === 2490487 || t.includes('Bid amount or bid constraints required'),
    error: {
      title: 'Bid strategy required',
      message: 'Meta requires a bid strategy when creating this ad set.',
      fix: 'Use Lowest cost (automatic) bidding, or set a bid cap if using cost cap / bid cap strategy.',
      code: 2490487,
    },
  },
  {
    match: (t) => t.includes('pixel') || t.includes('Pixel'),
    error: {
      title: 'Pixel required',
      message: 'Meta requires a pixel for this conversion setup.',
      fix: 'Select a pixel in Ad Set settings or choose a different conversion event.',
    },
  },
  {
    match: (t) => t.includes('permissions') || t.includes('OAuthException') && t.includes('permission'),
    error: {
      title: 'Missing permissions',
      message: 'Your Meta token does not have permission for this action.',
      fix: 'Regenerate the system user token with ads_management, ads_read, and business_management.',
      code: 'PERMISSION_MISSING',
      status: 403,
    },
  },
  {
    match: (t) => t.includes('rate limit') || t.includes('(#4)'),
    error: {
      title: 'Rate limited',
      message: 'Meta API rate limit reached.',
      fix: 'Wait a few minutes and retry failed ads from the job page.',
      code: 'META_RATE_LIMITED',
      status: 429,
    },
  },
  {
    match: (t) => t.includes('image') || t.includes('file_size'),
    error: {
      title: 'Image upload failed',
      message: 'Meta rejected one or more image files.',
      fix: 'Ensure files are valid JPG/PNG/WebP and re-run validation.',
    },
  },
];

type MetaErrorBody = {
  message?: string;
  error_user_msg?: string;
  error_user_title?: string;
  error_subcode?: number;
  code?: number;
  type?: string;
  fbtrace_id?: string;
  is_transient?: boolean;
};

export function parseMetaApiError(raw: string | Error): FriendlyMetaError {
  const structured = extractStructuredHttpError(raw);
  if (structured) {
    return structured;
  }

  const text = typeof raw === 'string' ? raw : raw.message;
  let subcode: number | undefined;
  try {
    const parsed = JSON.parse(text) as { error?: MetaErrorBody };
    const err = parsed.error;
    subcode = err?.error_subcode;
    const userMsg = err?.error_user_msg?.trim();
    const msg = err?.message ?? text;
    const detail = userMsg || msg;

    for (const rule of RULES) {
      if (rule.match(msg, subcode) || rule.match(detail, subcode)) {
        return {
          ...rule.error,
          message: userMsg && userMsg !== 'Invalid parameter' ? userMsg : rule.error.message,
        };
      }
    }

    return {
      title: err?.error_user_title ?? 'Meta API error',
      message: detail,
      code: subcode ?? err?.code,
      details: err
        ? {
            code: err.code,
            type: err.type,
            error_subcode: err.error_subcode,
            fbtrace_id: err.fbtrace_id,
            is_transient: err.is_transient,
            error_user_title: err.error_user_title,
            error_user_msg: err.error_user_msg,
          }
        : undefined,
    };
  } catch {
    for (const rule of RULES) {
      if (rule.match(text, subcode)) return rule.error;
    }
    return { title: 'Error', message: text };
  }
}

function extractStructuredHttpError(raw: string | Error): FriendlyMetaError | null {
  const maybe = raw as Error & {
    getResponse?: () => unknown;
    getStatus?: () => number;
  };
  if (typeof maybe.getResponse !== 'function') return null;
  const response = maybe.getResponse();
  if (typeof response !== 'object' || response === null) return null;

  const obj = response as {
    message?: unknown;
    code?: unknown;
    details?: Record<string, unknown>;
  };
  const message = typeof obj.message === 'string' ? obj.message : maybe.message;
  const code = typeof obj.code === 'string' || typeof obj.code === 'number' ? obj.code : undefined;
  const details = obj.details;
  return {
    title: titleForCode(code),
    message,
    fix: typeof details?.fix === 'string' ? details.fix : undefined,
    code,
    status: typeof maybe.getStatus === 'function' ? maybe.getStatus() : undefined,
    details,
  };
}

function titleForCode(code: string | number | undefined): string {
  switch (code) {
    case 'TOKEN_EXPIRED':
      return 'Token expired';
    case 'TOKEN_INVALID':
      return 'Invalid token';
    case 'NO_INSTAGRAM':
      return 'Instagram required';
    case 'NO_PAGE_FOUND':
      return 'No Facebook Page';
    case 'PERMISSION_MISSING':
      return 'Missing permissions';
    case 'META_RATE_LIMITED':
      return 'Rate limited';
    case 'META_RESOURCE_NOT_FOUND':
    case 'NO_AD_ACCOUNTS':
    case 'ACCOUNT_NOT_AUTHORIZED':
      return 'Meta asset not found';
    case 'META_TIMEOUT':
      return 'Meta request timed out';
    case 'META_NETWORK_ERROR':
      return 'Meta connection failed';
    case 'META_GRAPH_UNAVAILABLE':
      return 'Meta unavailable';
    default:
      return 'Meta API error';
  }
}

function isAppCredentialsMismatchText(text: string): boolean {
  const lower = text.toLowerCase();
  return (
    lower.includes('app_id in the input_token did not match the viewing app') ||
    lower.includes('input_token did not match the viewing app') ||
    lower.includes('cannot call api for app') ||
    lower.includes('invalid client') ||
    lower.includes('appsecret_proof')
  );
}
