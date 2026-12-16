import type { FacebookAuthProvider } from "firebase/auth";
import { META_FACEBOOK_POPUP_SCOPES } from '@bulk-ads/shared';
import { firebaseConfig, isFirebaseConfigured } from "./config";

/**
 * Initial authentication intentionally requests identity scopes only. Business
 * asset permissions are requested by the separate Meta connection flow after
 * sign-in; requesting them here makes the Firebase popup depend on Meta app
 * review/configuration and can cause Meta to close the popup before Firebase
 * receives a result.
 */
export const FIREBASE_FACEBOOK_OAUTH_SCOPES = ['public_profile', 'email'] as const;
export const FIREBASE_FACEBOOK_BUSINESS_SCOPES = [...META_FACEBOOK_POPUP_SCOPES] as const;

export function getFirebaseOAuthRedirectUri(): string {
  const override = process.env.NEXT_PUBLIC_FIREBASE_AUTH_REDIRECT_URI?.trim();
  if (override) return override;

  const projectId = firebaseConfig.projectId ?? "YOUR_PROJECT_ID";
  return `https://${projectId}.firebaseapp.com/__/auth/handler`;
}

export function getFacebookLoginConfigId(): string | undefined {
  const id = process.env.NEXT_PUBLIC_FACEBOOK_LOGIN_CONFIG_ID?.trim();
  return id || undefined;
}

export function getEffectiveOAuthScopes(
  provider: FacebookAuthProvider,
): string[] {
  const configId = provider.getCustomParameters()?.config_id;
  if (typeof configId === "string" && configId) {
    return [`config_id:${configId}`];
  }
  const custom = provider.getCustomParameters()?.scope;
  if (typeof custom === "string" && custom.trim()) {
    return custom
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
  }
  const added = provider.getScopes();
  return added.length > 0 ? [...added] : [...FIREBASE_FACEBOOK_OAUTH_SCOPES];
}

/** Dev-only diagnostic logging — never shown in UI */
export function logOAuthPreflight(provider: FacebookAuthProvider): void {
  if (process.env.NODE_ENV !== "development") return;
  const metaAppId = process.env.NEXT_PUBLIC_META_APP_ID?.trim() ?? "(unset)";
  const configId = getFacebookLoginConfigId();
  console.info("[Facebook Auth] OAuth preflight", {
    firebaseConfigured: isFirebaseConfigured(),
    firebaseProjectId: firebaseConfig.projectId ?? "(missing)",
    facebookAppId: metaAppId,
    facebookLoginConfigId: configId ?? "(business connection only)",
    flow: 'identity-only',
    requestedScopes: getEffectiveOAuthScopes(provider),
    oauthRedirectUri: getFirebaseOAuthRedirectUri(),
  });
}
