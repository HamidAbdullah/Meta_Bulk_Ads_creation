import { FirebaseError } from 'firebase/app';

export interface NormalizedAuthError {
  code?: string;
  message: string;
}

/** Extract code + message from Firebase / popup errors (Error objects log as `{}` in console). */
export function normalizeAuthError(error: unknown): NormalizedAuthError {
  if (error instanceof FirebaseError) {
    return { code: error.code, message: error.message || error.code };
  }

  if (error instanceof Error) {
    const code =
      typeof (error as Error & { code?: string }).code === 'string'
        ? (error as Error & { code?: string }).code
        : undefined;
    return { code, message: error.message || code || error.name };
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
    return { code, message };
  }

  return { message: String(error) };
}
