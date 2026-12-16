import 'server-only';

import { cookies } from 'next/headers';
import { FIREBASE_ID_TOKEN_COOKIE } from '@/lib/firebase/session-cookie';

type FirebaseLookupUser = {
  localId?: string;
  email?: string;
  displayName?: string;
  disabled?: boolean;
  emailVerified?: boolean;
  providerUserInfo?: Array<{ providerId?: string }>;
};

type FirebaseLookupResponse = {
  users?: FirebaseLookupUser[];
  error?: { message?: string };
};

export type VerifiedFirebaseUser = {
  uid: string;
  email: string | null;
  displayName: string | null;
  emailVerified: boolean;
  signInProvider: 'facebook.com';
};

export class FirebaseSessionError extends Error {
  status: number;

  constructor(message = 'Authentication required', status = 401) {
    super(message);
    this.name = 'FirebaseSessionError';
    this.status = status;
  }
}

function getFirebaseApiKey() {
  const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY?.trim();

  if (!apiKey) {
    throw new FirebaseSessionError('NEXT_PUBLIC_FIREBASE_API_KEY is not configured', 500);
  }

  return apiKey;
}

function decodeTokenExpiry(idToken: string) {
  const [, payload] = idToken.split('.');
  if (!payload) return null;

  try {
    const normalized = payload.replace(/-/g, '+').replace(/_/g, '/');
    const padded = normalized.padEnd(normalized.length + ((4 - (normalized.length % 4)) % 4), '=');
    const decoded = JSON.parse(Buffer.from(padded, 'base64').toString('utf8')) as {
      exp?: number;
    };
    return typeof decoded.exp === 'number' ? decoded.exp : null;
  } catch {
    return null;
  }
}

export function getFirebaseIdTokenMaxAgeSeconds(idToken: string) {
  const expiry = decodeTokenExpiry(idToken);
  if (!expiry) return 3600;

  return Math.max(0, Math.min(3600, expiry - Math.floor(Date.now() / 1000)));
}

export async function verifyFirebaseIdToken(idToken: string): Promise<VerifiedFirebaseUser> {
  if (!idToken) {
    throw new FirebaseSessionError();
  }

  const response = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(getFirebaseApiKey())}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken }),
      cache: 'no-store',
    },
  );

  const body = (await response.json().catch(() => ({}))) as FirebaseLookupResponse;

  if (!response.ok) {
    throw new FirebaseSessionError(
      body.error?.message ?? 'Invalid or expired Firebase session',
      response.status === 400 ? 401 : response.status,
    );
  }

  const user = body.users?.[0];

  if (!user?.localId || user.disabled) {
    throw new FirebaseSessionError('Firebase user is unavailable');
  }

  if (!user.providerUserInfo?.some((provider) => provider.providerId === 'facebook.com')) {
    throw new FirebaseSessionError('Facebook authentication is required', 403);
  }

  return {
    uid: user.localId,
    email: user.email ?? null,
    displayName: user.displayName ?? null,
    emailVerified: Boolean(user.emailVerified),
    signInProvider: 'facebook.com',
  };
}

export async function getFirebaseUserFromCookies() {
  const cookieStore = await cookies();
  const idToken = cookieStore.get(FIREBASE_ID_TOKEN_COOKIE)?.value;

  if (!idToken) {
    throw new FirebaseSessionError();
  }

  return verifyFirebaseIdToken(idToken);
}
