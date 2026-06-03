export interface FriendlyMetaError {
  title: string;
  message: string;
  fix?: string;
  code?: string | number;
}

const RULES: Array<{
  match: (text: string, subcode?: number) => boolean;
  error: FriendlyMetaError;
}> = [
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
    },
  },
  {
    match: (t) => t.includes('rate limit') || t.includes('(#4)'),
    error: {
      title: 'Rate limited',
      message: 'Meta API rate limit reached.',
      fix: 'Wait a few minutes and retry failed ads from the job page.',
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
};

export function parseMetaApiError(raw: string | Error): FriendlyMetaError {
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
    };
  } catch {
    for (const rule of RULES) {
      if (rule.match(text, subcode)) return rule.error;
    }
    return { title: 'Error', message: text };
  }
}
