/**
 * Nest uses CommonJS + classic moduleResolution, which cannot resolve
 * `@polar-sh/sdk/webhooks` package exports. Require the CJS build directly.
 */
// eslint-disable-next-line @typescript-eslint/no-require-imports
const webhooks = require('@polar-sh/sdk/webhooks.js') as {
  validateEvent: (
    body: string | Buffer,
    headers: Record<string, string>,
    secret: string,
  ) => { type: string; data: unknown };
  WebhookVerificationError: new (message?: string) => Error;
};

export const validateEvent = webhooks.validateEvent;
export const WebhookVerificationError = webhooks.WebhookVerificationError;
