import { useAuthStore } from '@/stores/auth-store';

/** Use same-origin proxy on HTTPS (ngrok) to avoid mixed-content blocking. */
function resolveApiBaseUrl(): string {
  const configured = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api/v1';
  if (typeof window === 'undefined') return configured;
  const { protocol, hostname } = window.location;
  if (protocol === 'https:' && hostname !== 'localhost' && hostname !== '127.0.0.1') {
    return '/api/v1';
  }
  return configured;
}

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

let refreshPromise: Promise<string | null> | null = null;

async function refreshAccessToken(): Promise<string | null> {
  if (refreshPromise) return refreshPromise;

  refreshPromise = (async () => {
    const { refreshToken, user, setAuth, logout } = useAuthStore.getState();
    if (!refreshToken || !user) {
      logout();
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
      logout();
      if (typeof window !== 'undefined' && !window.location.pathname.startsWith('/login')) {
        window.location.href = '/login';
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

  if (res.status === 401 && !retried && !path.startsWith('/auth/')) {
    const newToken = await refreshAccessToken();
    if (newToken) return request<T>(path, options, newToken, true);
  }

  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as {
      message?: string | string[];
      error?: string;
      development?: { hint?: string };
    };
    const raw = err.message;
    let message = Array.isArray(raw)
      ? raw.join('. ')
      : typeof raw === 'string'
        ? raw
        : typeof err.error === 'string' && err.error !== 'FACEBOOK_AUTH_FAILED'
          ? err.error
          : res.statusText || 'Request failed';
    if (process.env.NODE_ENV === 'development' && err.development?.hint) {
      message = `${message} ${err.development.hint}`;
    }
    throw new ApiError(res.status, message);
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
  upload: <T>(path: string, formData: FormData, token?: string | null) =>
    request<T>(path, { method: 'POST', body: formData }, token),
};
