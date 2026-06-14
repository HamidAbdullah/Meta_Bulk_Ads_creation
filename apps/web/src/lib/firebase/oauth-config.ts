import type { FacebookAuthProvider } from "firebase/auth";
import { firebaseConfig, isFirebaseConfigured } from "./config";

/**
 * Facebook Login for Business scopes — requested on every login popup.
 *
 * ads_management is required to:
 *   - create/manage campaigns, ad sets, and ads
 *   - call /{ad-account}/campaigns, /{ad-account}/adsets, etc.
 *
 * ads_read is required to:
 *   - list ad accounts via /me/adaccounts
 *
 * business_management is required to:
 *   - list Business Managers via /me/businesses
 *   - access owned_ad_accounts and client_ad_accounts
 *
 * pages_show_list is required to:
 *   - list Facebook Pages via /me/accounts
 *
 * Note: these scopes must also be added in your Meta App dashboard under
 * "Facebook Login" → Permissions, and if the app is in development mode
 * only test users/admins/developers of the app can grant them.
 */
export const FIREBASE_FACEBOOK_OAUTH_SCOPES = [
  "pages_show_list",
  "business_management",
  "ads_read",
  "ads_management",
] as const;

export function getFirebaseOAuthRedirectUri(): string {
  const projectId = firebaseConfig.projectId ?? "YOUR_PROJECT_ID";
  // return `https://${projectId}.firebaseapp.com/__/auth/handler`;
  return `https://nastily-demeanor-shimmer.ngrok-free.dev/__/auth/handler`;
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
    facebookLoginConfigId: configId ?? "(scopes mode)",
    requestedScopes: getEffectiveOAuthScopes(provider),
    oauthRedirectUri: getFirebaseOAuthRedirectUri(),
  });
}
