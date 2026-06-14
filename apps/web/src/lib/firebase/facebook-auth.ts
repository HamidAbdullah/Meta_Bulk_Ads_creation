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
import { normalizeAuthError } from './auth-error.util';
import {
  FIREBASE_FACEBOOK_OAUTH_SCOPES,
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
 * Facebook Login for Business: use config_id from Meta dashboard OR business scopes.
 *
 * auth_type: 'rerequest' — forces Facebook to show the permission dialog again
 * even if the user previously declined some permissions (pages_show_list,
 * business_management). Without this, Facebook silently skips declined scopes
 * and the token comes back missing them with no error shown to the user.
 *
 * @see https://developers.facebook.com/docs/facebook-login/facebook-login-for-business/
 */
function buildFacebookProvider(forceRerequest = false): FacebookAuthProvider {
  const provider = new FacebookAuthProvider();
  const configId = getFacebookLoginConfigId();

  if (configId) {
    provider.setCustomParameters({
      config_id: configId,
      // rerequest still needed even with config_id to re-show declined permissions
      ...(forceRerequest && { auth_type: 'rerequest' }),
    });
  } else {
    // Always use rerequest so previously-declined scopes are shown again
    provider.setCustomParameters({ auth_type: 'rerequest' });
    for (const scope of FIREBASE_FACEBOOK_OAUTH_SCOPES) {
      provider.addScope(scope);
    }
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

export async function signInWithFacebookPopup(rerequest = true): Promise<FacebookSignInResult> {
  const auth = getFirebaseAuth();
  const provider = buildFacebookProvider(rerequest);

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
    const result = await signInWithPopup(auth, provider);
    const credential = FacebookAuthProvider.credentialFromResult(result);
    console.log('credential', credential);
    console.log('result', result);
    console.log('provider', provider);
    console.log('auth', auth);
    console.log('rerequest', rerequest);
    console.log('window', window);
    console.log('location', window.location);
    console.log('protocol', window.location.protocol);
    console.log('hostname', window.location.hostname);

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
    const normalized = normalizeAuthError(error);
    const message = parseFacebookAuthError(error);
    const invalidScopes = extractInvalidScopes(normalized.message);
    if (isDev) {
      console.error(`${LOG_PREFIX} Login failed`, {
        code: normalized.code,
        message: normalized.message,
        userMessage: message,
        effectiveScopes: getEffectiveOAuthScopes(provider),
        invalidScopes,
        hostname: typeof window !== 'undefined' ? window.location.hostname : undefined,
      });
    }
    throw new FacebookAuthError(message, normalized.code, error);
  }
}

export async function signOutFirebase(): Promise<void> {
  const auth = getFirebaseAuth();
  await firebaseSignOut(auth);
}
