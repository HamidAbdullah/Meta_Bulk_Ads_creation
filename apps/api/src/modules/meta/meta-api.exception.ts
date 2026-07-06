import { HttpException, HttpStatus } from '@nestjs/common';
import { META_RATE_LIMIT_ERROR_CODES } from '../../common/utils/retry.util';

export interface MetaGraphErrorBody {
  message?: string;
  type?: string;
  code?: number;
  error_subcode?: number;
  fbtrace_id?: string;
  is_transient?: boolean;
  error_user_title?: string;
  error_user_msg?: string;
  error_data?: unknown;
}

export interface MetaApiErrorDetails extends Record<string, unknown> {
  source: 'meta_graph' | 'meta_transport' | 'meta_connect';
  path?: string;
  httpStatus?: number;
  message?: string;
  type?: string;
  code?: number;
  error_subcode?: number;
  fbtrace_id?: string;
  is_transient?: boolean;
  error_user_title?: string;
  error_user_msg?: string;
  error_data?: unknown;
}

export interface MetaApiErrorResponse {
  success: false;
  code: string;
  message: string;
  details: MetaApiErrorDetails;
}

export class MetaApiException extends HttpException {
  constructor(status: HttpStatus, code: string, message: string, details: MetaApiErrorDetails) {
    super(
      {
        success: false,
        code,
        message,
        details,
      } satisfies MetaApiErrorResponse,
      status,
    );
  }
}

export class MetaGraphApiException extends MetaApiException {
  readonly graphError: MetaGraphErrorBody;

  constructor(httpStatus: number, graphError: MetaGraphErrorBody, path?: string) {
    const mapped = mapGraphErrorToHttp(graphError, httpStatus);
    super(mapped.status, mapped.code, mapped.message, {
      source: 'meta_graph',
      path,
      httpStatus,
      message: graphError.message,
      type: graphError.type,
      code: graphError.code,
      error_subcode: graphError.error_subcode,
      fbtrace_id: graphError.fbtrace_id,
      is_transient: graphError.is_transient,
      error_user_title: graphError.error_user_title,
      error_user_msg: graphError.error_user_msg,
      error_data: graphError.error_data,
    });
    this.graphError = graphError;
    (this as unknown as { code?: number }).code = graphError.code;
  }
}

export class MetaTransportException extends MetaApiException {
  constructor(error: unknown, path?: string) {
    const transport = extractTransportCause(error);
    const isTimeout = isTimeoutCause(transport.code, transport.name, transport.message);
    super(
      HttpStatus.SERVICE_UNAVAILABLE,
      'NETWORK_ERROR',
      isTimeout ? 'Meta Graph API request timed out.' : 'Could not reach Meta Graph API.',
      {
        source: 'meta_transport',
        path,
        message: transport.message,
        type: transport.name,
        code: undefined,
        causeCode: transport.code,
        causeMessage: transport.causeMessage,
      },
    );
    (this as unknown as { cause?: unknown }).cause = error;
  }
}

export function metaConnectException(
  status: HttpStatus,
  code: string,
  message: string,
  details: Omit<MetaApiErrorDetails, 'source'> = {},
): MetaApiException {
  return new MetaApiException(status, code, message, {
    source: 'meta_connect',
    ...details,
  });
}

function mapGraphErrorToHttp(
  error: MetaGraphErrorBody,
  httpStatus: number,
): { status: HttpStatus; code: string; message: string } {
  const text = `${error.message ?? ''} ${error.error_user_msg ?? ''}`.toLowerCase();
  const graphCode = error.code;
  const subcode = error.error_subcode;

  if (graphCode === 190 && (subcode === 463 || text.includes('expired') || text.includes('session has expired'))) {
    return {
      status: HttpStatus.UNAUTHORIZED,
      code: 'TOKEN_EXPIRED',
      message: 'Access token expired.',
    };
  }

  if (graphCode === 190 || text.includes('invalid oauth') || text.includes('invalid access token')) {
    return {
      status: HttpStatus.UNAUTHORIZED,
      code: 'TOKEN_INVALID',
      message: 'Access token is invalid.',
    };
  }

  if (text.includes('app_id in the input_token') || text.includes('app id in the input_token')) {
    return {
      status: HttpStatus.UNAUTHORIZED,
      code: 'TOKEN_INVALID',
      message: 'Access token is invalid.',
    };
  }

  if (isPermissionError(graphCode, text)) {
    return {
      status: HttpStatus.FORBIDDEN,
      code: 'MISSING_PERMISSION',
      message: 'Meta permission missing.',
    };
  }

  if (
    httpStatus === HttpStatus.TOO_MANY_REQUESTS ||
    (typeof graphCode === 'number' &&
      META_RATE_LIMIT_ERROR_CODES.includes(graphCode as (typeof META_RATE_LIMIT_ERROR_CODES)[number]))
  ) {
    return {
      status: HttpStatus.TOO_MANY_REQUESTS,
      code: 'RATE_LIMITED',
      message: 'Meta API rate limit reached.',
    };
  }

  if (httpStatus === HttpStatus.NOT_FOUND || graphCode === 803 || text.includes('does not exist')) {
    return {
      status: HttpStatus.NOT_FOUND,
      code: 'META_RESOURCE_NOT_FOUND',
      message: 'Meta resource was not found.',
    };
  }

  if (error.is_transient || httpStatus >= 500) {
    return {
      status: HttpStatus.SERVICE_UNAVAILABLE,
      code: 'META_GRAPH_UNAVAILABLE',
      message: 'Meta Graph API is temporarily unavailable.',
    };
  }

  return {
    status: statusFromGraphHttpStatus(httpStatus),
    code: 'META_API_ERROR',
    message: error.error_user_msg || error.message || 'Meta API request failed.',
  };
}

function isPermissionError(code: number | undefined, text: string): boolean {
  if (code === 10 || code === 200 || code === 294) return true;
  if (code === 100 && text.includes('permission')) return true;
  return (
    text.includes('missing permission') ||
    text.includes('permission') && (
      text.includes('denied') ||
      text.includes('not granted') ||
      text.includes('must be granted') ||
      text.includes('requires')
    )
  );
}

function statusFromGraphHttpStatus(status: number): HttpStatus {
  if (status === 400) return HttpStatus.BAD_REQUEST;
  if (status === 401) return HttpStatus.UNAUTHORIZED;
  if (status === 403) return HttpStatus.FORBIDDEN;
  if (status === 404) return HttpStatus.NOT_FOUND;
  if (status === 429) return HttpStatus.TOO_MANY_REQUESTS;
  if (status >= 500) return HttpStatus.SERVICE_UNAVAILABLE;
  return HttpStatus.INTERNAL_SERVER_ERROR;
}

function extractTransportCause(error: unknown): {
  name?: string;
  message?: string;
  code?: string;
  causeMessage?: string;
} {
  const err = error as { name?: string; message?: string; code?: unknown; cause?: unknown };
  const cause = err.cause as { message?: string; code?: unknown } | undefined;
  return {
    name: err.name,
    message: err.message,
    code: typeof err.code === 'string' ? err.code : typeof cause?.code === 'string' ? cause.code : undefined,
    causeMessage: cause?.message,
  };
}

function isTimeoutCause(code?: string, name?: string, message?: string): boolean {
  const lower = `${name ?? ''} ${message ?? ''}`.toLowerCase();
  return (
    code === 'ETIMEDOUT' ||
    code === 'UND_ERR_CONNECT_TIMEOUT' ||
    code === 'UND_ERR_HEADERS_TIMEOUT' ||
    lower.includes('timeout') ||
    lower.includes('aborted')
  );
}
