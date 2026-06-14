import type { FacebookAuthProvider } from "firebase/auth";
import { META_FACEBOOK_POPUP_SCOPES } from '@bulk-ads/shared';
import { firebaseConfig, isFirebaseConfigured } from "./config";

/**
 * Facebook Login for Business scopes — requested on every login popup.
 * Canonical popup list lives in @bulk-ads/shared (META_FACEBOOK_POPUP_SCOPES).
 *
 * pages_show_list — list Facebook Pages via /me/accounts
 * pages_read_engagement — Meta dependency for ads_management; Page/IG linkage
 * read_insights — Page Insights on dashboard (GET /{page-id}/insights)
 * business_management — /me/businesses, owned/client ad accounts
 * ads_read — /me/adaccounts and read-only Marketing API
 * ads_management — create campaigns, ad sets, ads, creatives
 *
 * instagram_basic is validated after login but not requested here (often breaks popup).
 *
 * Also add these permissions in Meta App Dashboard → Facebook Login, and in
 * Login for Business config when using NEXT_PUBLIC_FACEBOOK_LOGIN_CONFIG_ID.
 */
export const FIREBASE_FACEBOOK_OAUTH_SCOPES = [...META_FACEBOOK_POPUP_SCOPES] as const;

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
    facebookLoginConfigId: configId ?? "(scopes mode)",
    requestedScopes: getEffectiveOAuthScopes(provider),
    oauthRedirectUri: getFirebaseOAuthRedirectUri(),
  });
}
