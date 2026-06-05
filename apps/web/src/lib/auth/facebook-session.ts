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
  adAccounts?: Array<{
    id: string;
    metaAccountId: string;
    accountName: string | null;
    isSelected: boolean;
  }>;
  needsAccountSelection?: boolean;
  assetSync?: {
    adAccountCount: number;
    pageCount: number;
    instagramCount: number;
    businessCount?: number;
    warnings: string[];
  };
  userMessage?: { code: string; title: string; message: string; fix?: string };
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
      avatar: facebook.pictureUrl ?? undefined,
      pictureUrl: facebook.pictureUrl ?? undefined,
    },
    appJwt ?? null,
  );
}
