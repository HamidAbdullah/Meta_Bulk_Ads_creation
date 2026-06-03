import type { FacebookAuthProvider } from 'firebase/auth';
import { firebaseConfig, isFirebaseConfigured } from './config';

const LOG_PREFIX = '[Facebook Auth]';

/**
 * Facebook Login for Business requires at least one business permission.
 * `public_profile` alone causes: "This app needs at least one supported permission."
 * Do not request `email` here (invalid for many apps in OAuth scope string).
 */
export const FIREBASE_FACEBOOK_OAUTH_SCOPES = [
  'pages_show_list',
  'business_management',
  'ads_read',
] as const;

export function getFirebaseOAuthRedirectUri(): string {
  const projectId = firebaseConfig.projectId ?? 'YOUR_PROJECT_ID';
  return `https://${projectId}.firebaseapp.com/__/auth/handler`;
}

export function getFacebookLoginConfigId(): string | undefined {
  const id = process.env.NEXT_PUBLIC_FACEBOOK_LOGIN_CONFIG_ID?.trim();
  return id || undefined;
}

export function getEffectiveOAuthScopes(provider: FacebookAuthProvider): string[] {
  const configId = provider.getCustomParameters()?.config_id;
  if (typeof configId === 'string' && configId) {
    return [`config_id:${configId}`];
  }
  const custom = provider.getCustomParameters()?.scope;
  if (typeof custom === 'string' && custom.trim()) {
    return custom.split(',').map((s) => s.trim()).filter(Boolean);
  }
  const added = provider.getScopes();
  return added.length > 0 ? [...added] : [...FIREBASE_FACEBOOK_OAUTH_SCOPES];
}

export function logOAuthPreflight(provider: FacebookAuthProvider): void {
  const metaAppId = process.env.NEXT_PUBLIC_META_APP_ID ?? '(set META_APP_ID on API; same as Firebase Facebook App ID)';
  const configId = getFacebookLoginConfigId();
  console.info(`${LOG_PREFIX} OAuth preflight`, {
    firebaseConfigured: isFirebaseConfigured(),
    firebaseProjectId: firebaseConfig.projectId ?? '(missing)',
    firebaseAuthDomain: firebaseConfig.authDomain ?? '(missing)',
    facebookAppId: metaAppId,
    facebookLoginConfigId: configId ?? '(not set — using scopes)',
    requestedScopes: getEffectiveOAuthScopes(provider),
    providerScopesViaAddScope: provider.getScopes(),
    customParameters: provider.getCustomParameters(),
    oauthRedirectUri: getFirebaseOAuthRedirectUri(),
    authorizedDomainsChecklist: ['localhost', '127.0.0.1', firebaseConfig.authDomain].filter(Boolean),
  });
}

export async function fetchServerOAuthDebug(apiBaseUrl: string): Promise<unknown> {
  try {
    const res = await fetch(`${apiBaseUrl}/auth/facebook/debug`);
    if (!res.ok) return { error: res.statusText };
    return res.json();
  } catch (e) {
    return { error: e instanceof Error ? e.message : 'Failed to fetch debug' };
  }
}
