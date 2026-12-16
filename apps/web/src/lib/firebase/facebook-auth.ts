import {
  FacebookAuthProvider,
  signInWithPopup,
  signOut as firebaseSignOut,
  browserLocalPersistence,
  setPersistence,
  type User,
} from 'firebase/auth';
import { getFirebaseAuth } from './config';
import { parseFacebookAuthError } from './facebook-auth-errors';
import { extractInvalidScopes } from './facebook-auth-errors.util';
import { formatAuthErrorForLog, normalizeAuthError } from './auth-error.util';
import {
  FIREBASE_FACEBOOK_OAUTH_SCOPES,
  FIREBASE_FACEBOOK_BUSINESS_SCOPES,
  getEffectiveOAuthScopes,
  getFacebookLoginConfigId,
  logOAuthPreflight,
} from './oauth-config';

export interface FacebookSignInResult {
  accessToken: string;
  facebookUserId: string;
  name: string | null;
  email: string | null;
  pictureUrl: string | null;
  firebaseUser: User;
  firebaseUid: string;
}

const LOG_PREFIX = '[Facebook Auth]';
const isDev = process.env.NODE_ENV === 'development';

/**
 * Authenticate the Facebook identity only. Business permissions belong to the
 * separate Meta asset authorization step after the user reaches the dashboard.
 */
function buildFacebookProvider(
  forceRerequest = false,
  businessAuthorization = false,
): FacebookAuthProvider {
  const provider = new FacebookAuthProvider();

  if (businessAuthorization) {
    const configId = getFacebookLoginConfigId();
    if (configId) {
      provider.setCustomParameters({
        config_id: configId,
        ...(forceRerequest && { auth_type: 'rerequest' }),
      });
    } else {
      provider.setCustomParameters({ auth_type: 'rerequest' });
      for (const scope of FIREBASE_FACEBOOK_BUSINESS_SCOPES) provider.addScope(scope);
    }
  } else {
    // Keep the identity popup independent of Login for Business configuration.
    // `public_profile` is supported by this Meta app. Do not request `email`:
    // Meta rejects it as an invalid scope for the current Business Login flow.
    provider.addScope(FIREBASE_FACEBOOK_OAUTH_SCOPES[0]);
  }

  return provider;
}

function maskAccessToken(token: string): string {
  if (token.length <= 12) return '***';
  return `${token.slice(0, 8)}…${token.slice(-4)}`;
}

function logAuthSuccess(result: FacebookSignInResult): void {
  if (!isDev) return;
  console.info(`${LOG_PREFIX} Login succeeded`, {
    firebaseUid: result.firebaseUid,
    facebookUserId: result.facebookUserId,
    displayName: result.name ?? '(not provided)',
    email: result.email ?? '(not provided)',
    accessToken: maskAccessToken(result.accessToken),
  });
}

export class FacebookAuthError extends Error {
  constructor(
    message: string,
    readonly code?: string,
    readonly cause?: unknown,
  ) {
    super(message);
    this.name = 'FacebookAuthError';
  }
}

/**
 * @param rerequest — force Facebook to re-show declined permissions
 * @param options.clearExistingSession — sign out Firebase first (required when switching FB accounts)
 */
export async function signInWithFacebookPopup(
  rerequest = true,
  options?: { clearExistingSession?: boolean; businessAuthorization?: boolean },
): Promise<FacebookSignInResult> {
  const auth = getFirebaseAuth();
  const provider = buildFacebookProvider(rerequest, options?.businessAuthorization ?? false);

  if (typeof window !== 'undefined') {
    const { protocol, hostname } = window.location;
    if (protocol !== 'https:' && hostname !== 'localhost' && hostname !== '127.0.0.1') {
      throw new FacebookAuthError(
        'Facebook login requires HTTPS. Open your ngrok URL (not localhost), click Visit Site, then try again.',
        'auth/insecure-origin',
      );
    }
  }

  logOAuthPreflight(provider);

  try {
    await setPersistence(auth, browserLocalPersistence);

    // Switching accounts while already signed into Firebase often yields a blank / cancelled popup.
    if (options?.clearExistingSession && auth.currentUser) {
      if (isDev) {
        console.info(`${LOG_PREFIX} Clearing existing Firebase session before login`, {
          uid: auth.currentUser.uid,
        });
      }
      await firebaseSignOut(auth);
    }

    const result = await signInWithPopup(auth, provider);
    const credential = FacebookAuthProvider.credentialFromResult(result);

    if (!credential?.accessToken) {
      throw new FacebookAuthError(
        'Facebook access token was not returned. Enable the Facebook provider in Firebase Console and verify Meta OAuth redirect URIs.',
        'auth/missing-facebook-token',
      );
    }

    const { user } = result;
    const facebookUserId =
      user.providerData.find((p) => p.providerId === 'facebook.com')?.uid ?? user.uid;

    const signInResult: FacebookSignInResult = {
      accessToken: credential.accessToken,
      facebookUserId,
      firebaseUid: user.uid,
      name: user.displayName,
      email: user.email,
      pictureUrl: user.photoURL,
      firebaseUser: user,
    };

    logAuthSuccess(signInResult);
    return signInResult;
  } catch (error) {
    // Already a typed app error (e.g. missing token) — don't wrap again.
    if (error instanceof FacebookAuthError) throw error;

    const normalized = normalizeAuthError(error);
    const message = parseFacebookAuthError(error);
    const invalidScopes = extractInvalidScopes(normalized.message);
    if (isDev) {
      // Next.js overlays print Error / sparse objects as `{}` — stringify everything.
      console.error(
        `${LOG_PREFIX} Login failed ${formatAuthErrorForLog(error, normalized)}`,
        {
          userMessage: message,
          effectiveScopes: getEffectiveOAuthScopes(provider),
          invalidScopes,
          hostname: typeof window !== 'undefined' ? window.location.hostname : undefined,
        },
      );
    }
    throw new FacebookAuthError(message, normalized.code, error);
  }
}

export async function signOutFirebase(): Promise<void> {
  const auth = getFirebaseAuth();
  await firebaseSignOut(auth);
}
