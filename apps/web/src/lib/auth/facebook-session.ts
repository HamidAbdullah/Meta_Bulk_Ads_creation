import { api } from '@/lib/api';
import type { FacebookSignInResult } from '@/lib/firebase/facebook-auth';

export interface AppAuthResponse {
  accessToken: string;
  refreshToken: string;
  expiresIn: string;
  user: {
    id: string;
    email: string;
    roleName: string;
    permissions: string[];
  };
  connected: boolean;
  facebook: {
    id: string;
    name: string | null;
    email: string | null;
    pictureUrl: string | null;
  };
}

/** Exchange Firebase Facebook credentials for application JWT */
export async function authenticateWithBackend(
  facebook: FacebookSignInResult,
  appJwt?: string | null,
): Promise<AppAuthResponse> {
  const firebaseIdToken = await facebook.firebaseUser.getIdToken();

  return api.post<AppAuthResponse>(
    '/auth/facebook',
    {
      accessToken: facebook.accessToken,
      facebookUserId: facebook.facebookUserId,
      firebaseIdToken,
      firebaseUid: facebook.firebaseUid,
      name: facebook.name ?? undefined,
      email: facebook.email ?? undefined,
      pictureUrl: facebook.pictureUrl ?? undefined,
    },
    appJwt ?? null,
  );
}
