import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export interface AuthUser {
  id: string;
  email: string;
  roleName: string;
  orgId: string;
  orgRole: string;
  orgName: string;
  permissions: string[];
}

export interface FacebookSession {
  id: string;
  name: string | null;
  email: string | null;
  pictureUrl: string | null;
}

interface AuthState {
  accessToken: string | null;
  refreshToken: string | null;
  user: AuthUser | null;
  facebook: FacebookSession | null;
  setAuth: (data: {
    accessToken: string;
    refreshToken: string;
    user: AuthUser;
    facebook?: FacebookSession | null;
  }) => void;
  setFacebook: (facebook: FacebookSession | null) => void;
  logout: () => void;
}

export const AUTH_STORAGE_KEY = 'bulk-ads-auth';
export const AUTH_EVENT = 'bulk-ads-auth-sync';

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      accessToken: null,
      refreshToken: null,
      user: null,
      facebook: null,
      setAuth: (data) => {
        set({
          accessToken: data.accessToken,
          refreshToken: data.refreshToken,
          user: data.user,
          facebook: data.facebook ?? null,
        });
        if (typeof window !== 'undefined') {
          window.localStorage.setItem(AUTH_EVENT, String(Date.now()));
        }
      },
      setFacebook: (facebook) => {
        set({ facebook });
        if (typeof window !== 'undefined') {
          window.localStorage.setItem(AUTH_EVENT, String(Date.now()));
        }
      },
      logout: () => {
        set({ accessToken: null, refreshToken: null, user: null, facebook: null });
        if (typeof window !== 'undefined') {
          void useAuthStore.persist.clearStorage();
          window.localStorage.setItem(AUTH_EVENT, String(Date.now()));
        }
      },
    }),
    { name: AUTH_STORAGE_KEY },
  ),
);

/** Sync auth state across browser tabs */
export function subscribeAuthTabSync(onChange: () => void): () => void {
  if (typeof window === 'undefined') return () => undefined;
  const handler = (e: StorageEvent) => {
    if (e.key === AUTH_STORAGE_KEY || e.key === AUTH_EVENT) onChange();
  };
  window.addEventListener('storage', handler);
  return () => window.removeEventListener('storage', handler);
}
