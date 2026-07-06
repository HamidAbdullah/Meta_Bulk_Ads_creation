import { HttpException, HttpStatus } from '@nestjs/common';

export type FacebookAuthStep =
  | 'validate_payload'
  | 'resolve_meta_credentials'
  | 'verify_facebook_token'
  | 'resolve_user'
  | 'exchange_long_lived_token'
  | 'store_user_token'
  | 'persist_facebook_account'
  | 'audit_log'
  | 'sync_user_profile'
  | 'issue_jwt'
  | 'sync_meta_assets';

export interface FacebookAuthErrorBody {
  error: 'FACEBOOK_AUTH_FAILED';
  message: string;
  step: FacebookAuthStep;
  statusCode: number;
  meta?: {
    graphCode?: number;
    graphType?: string;
    fbtraceId?: string;
  };
  development?: {
    stack?: string;
    cause?: string;
    hint?: string;
    configuredAppId?: string;
    tokenAppId?: string;
  };
}

export function isDevelopmentEnv(): boolean {
  return (process.env.NODE_ENV ?? 'development') === 'development';
}

export function parseMetaGraphError(message: string): {
  graphMessage?: string;
  graphCode?: number;
  graphType?: string;
  fbtraceId?: string;
} {
  try {
    const parsed = JSON.parse(message) as {
      error?: { message?: string; code?: number; type?: string; fbtrace_id?: string };
    };
    return {
      graphMessage: parsed.error?.message,
      graphCode: parsed.error?.code,
      graphType: parsed.error?.type,
      fbtraceId: parsed.error?.fbtrace_id,
    };
  } catch {
    return {};
  }
}

export function metaGraphAuthHint(graphMessage?: string): string | undefined {
  if (!graphMessage) return undefined;
  if (graphMessage.includes('appsecret_proof')) {
    return 'This token requires appsecret_proof, which BYOT mode does not use. Generate a standard User access token in Graph API Explorer instead.';
  }
  if (
    graphMessage.includes('Invalid Client ID') ||
    graphMessage.includes('Error validating application') ||
    graphMessage.includes('Cannot parse access token')
  ) {
    return 'Meta rejected the access token. Paste a fresh User access token from Graph API Explorer with ads_management and pages_show_list.';
  }
  if (graphMessage.includes('API calls from the server require an appsecret_proof')) {
    return 'Use a User access token from Graph API Explorer (BYOT). App-secret proof is not required for user tokens.';
  }
  return undefined;
}

export class FacebookAuthHttpException extends HttpException {
  constructor(body: FacebookAuthErrorBody) {
    super(body, body.statusCode);
  }
}

export function toFacebookAuthException(
  err: unknown,
  step: FacebookAuthStep,
  fallbackMessage: string,
): FacebookAuthHttpException {
  if (err instanceof FacebookAuthHttpException) {
    return err;
  }

  if (err instanceof HttpException && !(err instanceof FacebookAuthHttpException)) {
    const status = err.getStatus();
    const response = err.getResponse();
    const message =
      typeof response === 'string'
        ? response
        : typeof response === 'object' && response && 'message' in response
          ? String((response as { message: unknown }).message)
          : fallbackMessage;

    return new FacebookAuthHttpException({
      error: 'FACEBOOK_AUTH_FAILED',
      message: Array.isArray(message) ? message.join('; ') : message,
      step,
      statusCode: status,
      ...(isDevelopmentEnv() && {
        development: {
          stack: err.stack,
          cause: err.name,
        },
      }),
    });
  }

  const raw = err instanceof Error ? err.message : String(err);
  const graph = parseMetaGraphError(raw);
  const hint = metaGraphAuthHint(graph.graphMessage ?? raw);
  const isGraph = Boolean(graph.graphMessage);

  return new FacebookAuthHttpException({
    error: 'FACEBOOK_AUTH_FAILED',
    message: graph.graphMessage ?? raw ?? fallbackMessage,
    step,
    statusCode: isGraph ? HttpStatus.BAD_GATEWAY : HttpStatus.INTERNAL_SERVER_ERROR,
    meta: graph.graphCode
      ? {
          graphCode: graph.graphCode,
          graphType: graph.graphType,
          fbtraceId: graph.fbtraceId,
        }
      : undefined,
    ...(isDevelopmentEnv() && {
      development: {
        stack: err instanceof Error ? err.stack : undefined,
        cause: err instanceof Error ? err.name : undefined,
        hint,
      },
    }),
  });
}
