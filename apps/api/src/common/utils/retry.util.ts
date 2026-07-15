export interface RetryOptions {
  maxAttempts?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  retryOn?: (error: unknown) => boolean;
  /** Fixed backoff schedule in ms (overrides exponential when set). */
  backoffScheduleMs?: number[];
  onRetry?: (attempt: number, error: unknown, delayMs: number) => void;
}

/** Meta Marketing API rate-limit / throttle error codes. */
export const META_RATE_LIMIT_ERROR_CODES = [4, 17, 613, 80004] as const;

/** Backoff for Meta rate limits: 5s → 15s → 30s → 60s → 120s */
export const META_RATE_LIMIT_BACKOFF_MS = [5_000, 15_000, 30_000, 60_000, 120_000] as const;

export async function withExponentialRetry<T>(
  fn: () => Promise<T>,
  options: RetryOptions = {},
): Promise<T> {
  const maxAttempts = options.maxAttempts ?? 5;
  const baseDelayMs = options.baseDelayMs ?? 1000;
  const maxDelayMs = options.maxDelayMs ?? 60000;
  const retryOn = options.retryOn ?? (() => true);
  const schedule = options.backoffScheduleMs;

  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      if (attempt === maxAttempts || !retryOn(error)) throw error;
      const delay =
        schedule?.[attempt - 1] ??
        Math.min(baseDelayMs * Math.pow(2, attempt - 1), maxDelayMs);
      const jitter = Math.random() * 0.3 * delay;
      options.onRetry?.(attempt, error, delay + jitter);
      await new Promise((r) => setTimeout(r, delay + jitter));
    }
  }
  throw lastError;
}

export function extractMetaErrorCode(error: unknown): number | null {
  const msg = String((error as { message?: string })?.message ?? error);
  const match = msg.match(/\(#(\d+)\)/);
  if (match) return parseInt(match[1], 10);
  const code = (error as { code?: number })?.code;
  return typeof code === 'number' ? code : null;
}

export function isMetaRateLimitError(error: unknown): boolean {
  const msg = String((error as { message?: string })?.message ?? error).toLowerCase();
  const code = extractMetaErrorCode(error);
  const httpCode = (error as { code?: number })?.code;
  if (httpCode === 429) return true;
  if (code !== null && META_RATE_LIMIT_ERROR_CODES.includes(code as (typeof META_RATE_LIMIT_ERROR_CODES)[number])) {
    return true;
  }
  return (
    msg.includes('rate limit') ||
    msg.includes('request limit reached') ||
    msg.includes('user request limit') ||
    msg.includes('(#4)') ||
    msg.includes('(#17)') ||
    msg.includes('(#613)') ||
    msg.includes('(#80004)')
  );
}

/** @deprecated Use isMetaRateLimitError */
export function isRateLimitError(error: unknown): boolean {
  return isMetaRateLimitError(error);
}

export function isNetworkError(error: unknown): boolean {
  const code = (error as { code?: string })?.code;
  return ['ECONNRESET', 'ETIMEDOUT', 'ENOTFOUND', 'ECONNREFUSED'].includes(code ?? '');
}
