import type { User } from 'firebase/auth';
import { api } from '@/lib/api';
import { appPath } from '@/lib/app-path';
import { useAuthStore, type AuthUser } from '@/stores/auth-store';

type FirebaseCookieSessionResponse = {
  success?: boolean;
  error?: string;
};

type AppAuthResponse = {
  accessToken: string;
  refreshToken: string;
  expiresIn?: string;
  user: AuthUser;
};

type CreateFirebaseEmailSessionOptions = {
  idToken?: string;
  fullName?: string | null;
  refreshIdToken?: boolean;
  syncNextSession?: boolean;
};

export async function createFirebaseEmailAppSession(
  firebaseUser: User,
  options: CreateFirebaseEmailSessionOptions = {},
): Promise<AppAuthResponse> {
  const idToken =
    options.idToken ?? (await firebaseUser.getIdToken(options.refreshIdToken ?? false));
  const fullName = options.fullName ?? firebaseUser.displayName ?? null;

  if (options.syncNextSession !== false) {
    const response = await fetch(appPath('/api/auth/firebase/session'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken, fullName }),
    });
    const payload = (await response.json().catch(() => ({}))) as FirebaseCookieSessionResponse;

    if (!response.ok || !payload.success) {
      const errBody = payload as { error?: string; message?: string };
      throw new Error(
        errBody.error ?? errBody.message ?? 'Unable to create Firebase app session.',
      );
    }
  }

  const appSession = await api.post<AppAuthResponse>('/auth/firebase-email', {
    idToken,
    fullName,
  });

  useAuthStore.getState().setAuth(appSession);
  return appSession;
}
