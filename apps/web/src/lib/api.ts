import { useAuthStore } from '@/stores/auth-store';
import { clearLocalSession } from '@/lib/session-cleanup';

/** Use same-origin proxy on HTTPS (ngrok) to avoid mixed-content blocking. */
export function resolveApiBaseUrl(): string {
  const configured = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';
  if (typeof window === 'undefined') return configured;
  const { protocol, hostname } = window.location;
  if (protocol === 'https:' && hostname !== 'localhost' && hostname !== '127.0.0.1') {
    return '/api/v1';
  }
  return configured;
}

/** Socket.IO base URL — same-origin on HTTPS tunnels so /socket.io rewrites to the API. */
export function resolveWsBaseUrl(): string {
  const configured = process.env.NEXT_PUBLIC_WS_URL ?? 'http://localhost:4000';
  if (typeof window === 'undefined') return configured;
  const { protocol, hostname } = window.location;
  if (protocol === 'https:' && hostname !== 'localhost' && hostname !== '127.0.0.1') {
    return window.location.origin;
  }
  return configured;
}

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public details?: unknown,
    public code?: string,
  ) {
    super(message);
  }
}

type ApiErrorBody = {
  message?: string | string[] | { message?: string; development?: { hint?: string } };
  code?: string;
  error?: string;
  step?: string;
  development?: { hint?: string };
  details?: unknown;
};

let refreshPromise: Promise<string | null> | null = null;

async function refreshAccessToken(): Promise<string | null> {
  if (refreshPromise) return refreshPromise;

  refreshPromise = (async () => {
    const { refreshToken, user, setAuth } = useAuthStore.getState();
    if (!refreshToken || !user) {
      clearLocalSession();
      return null;
    }

    try {
      const res = await fetch(`${resolveApiBaseUrl()}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken }),
        credentials: 'include',
      });
      if (!res.ok) throw new Error('Session expired');

      const data = (await res.json()) as {
        accessToken: string;
        refreshToken: string;
        user: typeof user;
      };
      setAuth(data);
      return data.accessToken;
    } catch {
      clearLocalSession();
      if (typeof window !== 'undefined' && !window.location.pathname.startsWith('/auth/sign-in')) {
        window.location.href = '/auth/sign-in';
      }
      return null;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

async function request<T>(
  path: string,
  options: RequestInit = {},
  token?: string | null,
  retried = false,
): Promise<T> {
  const headers: HeadersInit = {
    ...(options.headers as Record<string, string>),
  };
  if (!(options.body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
  }
  if (token) headers['Authorization'] = `Bearer ${token}`;

  const res = await fetch(`${resolveApiBaseUrl()}${path}`, { ...options, headers, credentials: 'include' });

  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as ApiErrorBody;
    const code = extractApiErrorCode(err);

    if (res.status === 401 && !retried && !path.startsWith('/auth/') && shouldRefreshAuthToken(code)) {
      const newToken = await refreshAccessToken();
      if (newToken) return request<T>(path, options, newToken, true);
    }

    const nested =
      typeof err.message === 'object' && err.message !== null && !Array.isArray(err.message)
        ? err.message
        : undefined;
    const raw = nested?.message ?? err.message;
    let message = Array.isArray(raw)
      ? raw.join('. ')
      : typeof raw === 'string'
        ? raw
        : typeof err.error === 'string' && err.error !== 'FACEBOOK_AUTH_FAILED'
          ? err.error
          : res.statusText || 'Request failed';
    const hint = err.development?.hint ?? nested?.development?.hint;
    if (process.env.NODE_ENV === 'development' && hint) {
      message = `${message} ${hint}`;
    }
    if (res.status === 502 && message === 'Bad Gateway') {
      message =
        'API returned 502. Ensure pnpm dev is running (API on port 4000), ngrok points to port 3000, and .env FRONTEND_URL matches your current ngrok URL.';
    }
    if (
      res.status >= 500 &&
      (message === 'Internal Server Error' ||
        message === 'Bad Gateway' ||
        message === 'Request failed')
    ) {
      const serverMsg = typeof raw === 'string' && raw !== 'Internal Server Error' ? raw : null;
      message =
        serverMsg ??
        'The API returned an error. Check server logs or retry in a moment.';
    }
    throw new ApiError(res.status, message, err.details, code);
  }
  if (res.status === 204) return undefined as T;
  return res.json();
}

export const api = {
  get: <T>(path: string, token?: string | null) => request<T>(path, { method: 'GET' }, token),
  post: <T>(path: string, body?: unknown, token?: string | null) =>
    request<T>(path, { method: 'POST', body: body ? JSON.stringify(body) : undefined }, token),
  patch: <T>(path: string, body?: unknown, token?: string | null) =>
    request<T>(path, { method: 'PATCH', body: body ? JSON.stringify(body) : undefined }, token),
  delete: <T>(path: string, token?: string | null) => request<T>(path, { method: 'DELETE' }, token),
  upload: <T>(path: string, formData: FormData, token?: string | null) =>
    request<T>(path, { method: 'POST', body: formData }, token),
  uploadWithProgress: <T>(
    path: string,
    formData: FormData,
    token?: string | null,
    options?: {
      onProgress?: (percent: number) => void;
      signal?: AbortSignal;
      mediaType?: 'IMAGE' | 'VIDEO';
    },
  ): Promise<T> =>
    new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', `${resolveApiBaseUrl()}${path}`);
      if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);
      xhr.withCredentials = true;
      // No xhr.timeout — large video folders can take many minutes.

      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable && options?.onProgress) {
          options.onProgress(Math.min(99, Math.round((event.loaded / event.total) * 100)));
        }
      };

      const onAbort = () => {
        xhr.abort();
        reject(new ApiError(0, 'Upload cancelled'));
      };
      options?.signal?.addEventListener('abort', onAbort, { once: true });

      xhr.onload = () => {
        options?.signal?.removeEventListener('abort', onAbort);
        if (xhr.status >= 200 && xhr.status < 300) {
          options?.onProgress?.(100);
          try {
            resolve((xhr.responseText ? JSON.parse(xhr.responseText) : undefined) as T);
          } catch {
            reject(new ApiError(xhr.status, 'Invalid response from server'));
          }
          return;
        }
        let errBody: ApiErrorBody = {};
        try {
          errBody = JSON.parse(xhr.responseText) as ApiErrorBody;
        } catch {
          /* ignore */
        }
        const raw = errBody.message;
        const serverMessage = Array.isArray(raw)
          ? raw.join('. ')
          : typeof raw === 'string'
            ? raw
            : xhr.statusText || 'Upload failed';
        reject(
          new ApiError(
            xhr.status,
            mapUploadFailureMessage(serverMessage, xhr.status, options?.mediaType),
            errBody.details,
            extractApiErrorCode(errBody),
          ),
        );
      };

      xhr.onerror = () => {
        options?.signal?.removeEventListener('abort', onAbort);
        reject(new ApiError(0, 'Network error during upload'));
      };

      xhr.onabort = () => {
        options?.signal?.removeEventListener('abort', onAbort);
        reject(new ApiError(0, 'Upload cancelled'));
      };

      xhr.send(formData);
    }),
};

function mapUploadFailureMessage(
  serverMessage: string,
  status: number,
  mediaType?: 'IMAGE' | 'VIDEO',
): string {
  const lower = serverMessage.toLowerCase();
  const cap = mediaType === 'VIDEO' ? '2 GB' : '100 MB';
  const noun = mediaType === 'VIDEO' ? 'Video' : 'Image';

  if (
    status === 413 ||
    lower.includes('payload too large') ||
    lower.includes('request entity too large') ||
    lower.includes('entity too large')
  ) {
    return 'Upload exceeds server limit. Try fewer files per request, or contact support if this persists.';
  }
  if (lower.includes('file too large') || lower.includes('limit_file_size')) {
    return `${noun} exceeds maximum size (${cap}).`;
  }
  return serverMessage || 'Upload failed';
}

function extractApiErrorCode(err: ApiErrorBody): string | undefined {
  return typeof err.code === 'string'
    ? err.code
    : typeof err.error === 'string'
      ? err.error
      : undefined;
}

function shouldRefreshAuthToken(code: string | undefined): boolean {
  if (!code) return true;
  return ['UNAUTHORIZED', 'Unauthorized', 'JWT_EXPIRED', 'AUTH_TOKEN_EXPIRED'].includes(code);
}
