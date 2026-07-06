import { HttpStatus } from '@nestjs/common';
import { extractMetaErrorCode, isNetworkError } from '../../common/utils/retry.util';
import { MetaGraphApiException, MetaTransportException } from './meta-api.exception';

describe('Meta API exceptions', () => {
  it('maps expired Meta OAuth responses to TOKEN_EXPIRED 401', () => {
    const exception = new MetaGraphApiException(
      400,
      {
        message:
          'Error validating access token: Session has expired on Monday, 06-Jul-26 06:00:00 PDT.',
        type: 'OAuthException',
        code: 190,
        error_subcode: 463,
        fbtrace_id: 'abc123',
      },
      'me',
    );

    expect(exception.getStatus()).toBe(HttpStatus.UNAUTHORIZED);
    expect(exception.getResponse()).toMatchObject({
      success: false,
      code: 'TOKEN_EXPIRED',
      message: 'Access token expired.',
      details: {
        source: 'meta_graph',
        path: 'me',
        httpStatus: 400,
        code: 190,
        error_subcode: 463,
        fbtrace_id: 'abc123',
      },
    });
    expect(extractMetaErrorCode(exception)).toBe(190);
  });

  it('maps undici fetch timeouts to retryable META_TIMEOUT 503', () => {
    const cause = new Error('Connect Timeout Error') as Error & { code?: string };
    cause.code = 'UND_ERR_CONNECT_TIMEOUT';
    const error = new TypeError('fetch failed') as TypeError & { cause?: Error };
    error.cause = cause;

    const exception = new MetaTransportException(error, 'debug_token');

    expect(exception.getStatus()).toBe(HttpStatus.SERVICE_UNAVAILABLE);
    expect(exception.getResponse()).toMatchObject({
      success: false,
      code: 'META_TIMEOUT',
      message: 'Meta Graph API request timed out.',
      details: {
        source: 'meta_transport',
        path: 'debug_token',
        causeCode: 'UND_ERR_CONNECT_TIMEOUT',
      },
    });
    expect(isNetworkError(exception)).toBe(true);
  });

  it('maps debug_token app mismatches to APP_CREDENTIALS_MISMATCH 400', () => {
    const exception = new MetaGraphApiException(
      400,
      {
        message: '(#100) The App_id in the input_token did not match the Viewing App',
        type: 'OAuthException',
        code: 100,
        fbtrace_id: 'trace-app-mismatch',
      },
      'debug_token',
    );

    expect(exception.getStatus()).toBe(HttpStatus.BAD_REQUEST);
    expect(exception.getResponse()).toMatchObject({
      success: false,
      code: 'APP_CREDENTIALS_MISMATCH',
      message: 'This access token was generated for a different Meta app.',
      details: {
        source: 'meta_graph',
        path: 'debug_token',
        code: 100,
        fbtrace_id: 'trace-app-mismatch',
      },
    });
  });
});
