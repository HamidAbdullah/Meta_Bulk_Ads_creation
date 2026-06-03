import { FirebaseError } from 'firebase/app';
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
import {
  FIREBASE_FACEBOOK_OAUTH_SCOPES,
  getEffectiveOAuthScopes,
  getFacebookLoginConfigId,
  logOAuthPreflight,
} from './oauth-debug';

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
 * @see https://developers.facebook.com/docs/facebook-login/facebook-login-for-business/
 */
function buildFacebookProvider(): FacebookAuthProvider {
  const provider = new FacebookAuthProvider();
  const configId = getFacebookLoginConfigId();

  if (configId) {
    provider.setCustomParameters({ config_id: configId });
  } else {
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
  console.info(`${LOG_PREFIX} Login succeeded`, {
    firebaseUid: result.firebaseUid,
    facebookUserId: result.facebookUserId,
    displayName: result.name ?? '(not provided)',
    email: result.email ?? '(not provided)',
    accessToken: isDev ? result.accessToken : maskAccessToken(result.accessToken),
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

export async function signInWithFacebookPopup(): Promise<FacebookSignInResult> {
  const auth = getFirebaseAuth();
  const provider = buildFacebookProvider();

  logOAuthPreflight(provider);
  console.info(`${LOG_PREFIX} Effective OAuth scopes:`, getEffectiveOAuthScopes(provider));

  try {
    await setPersistence(auth, browserLocalPersistence);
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
    const message = parseFacebookAuthError(error);
    const invalidScopes =
      error instanceof Error ? extractInvalidScopes(error.message) : null;
    console.error(`${LOG_PREFIX} Login failed`, {
      message,
      effectiveScopes: getEffectiveOAuthScopes(provider),
      invalidScopes,
      code: error instanceof FirebaseError ? error.code : undefined,
      raw: isDev ? error : undefined,
    });
    throw new FacebookAuthError(message, undefined, error);
  }
}

export async function signOutFirebase(): Promise<void> {
  const auth = getFirebaseAuth();
  await firebaseSignOut(auth);
}
