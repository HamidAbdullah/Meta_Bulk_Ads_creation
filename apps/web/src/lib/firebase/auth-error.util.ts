import { FirebaseError } from 'firebase/app';

export interface NormalizedAuthError {
  code?: string;
  message: string;
  /** Extra Firebase / browser fields for diagnostics (never rely on console.error of Error). */
  detail?: string;
}

/** Extract code + message from Firebase / popup errors (Error objects log as `{}` in console). */
export function normalizeAuthError(error: unknown): NormalizedAuthError {
  if (error instanceof FirebaseError) {
    const custom =
      error.customData && typeof error.customData === 'object'
        ? JSON.stringify(error.customData)
        : undefined;
    return {
      code: error.code,
      message: error.message || error.code,
      detail: custom,
    };
  }

  if (error instanceof Error) {
    const withCode = error as Error & { code?: string; customData?: unknown };
    const code = typeof withCode.code === 'string' ? withCode.code : undefined;
    return {
      code,
      message: error.message || code || error.name,
      detail: withCode.customData ? JSON.stringify(withCode.customData) : undefined,
    };
  }

  if (typeof error === 'object' && error !== null) {
    const record = error as Record<string, unknown>;
    const code = typeof record.code === 'string' ? record.code : undefined;
    const message =
      typeof record.message === 'string'
        ? record.message
        : typeof record.errorMessage === 'string'
          ? record.errorMessage
          : code ?? 'Unknown auth error';
    return { code, message, detail: JSON.stringify(record) };
  }

  return { message: String(error) };
}

/** Safe for Next.js overlay — plain Error objects render as `{}` there. */
export function formatAuthErrorForLog(error: unknown, normalized: NormalizedAuthError): string {
  return JSON.stringify(
    {
      code: normalized.code ?? null,
      message: normalized.message,
      detail: normalized.detail ?? null,
      name: error instanceof Error ? error.name : typeof error,
    },
    null,
    0,
  );
}
