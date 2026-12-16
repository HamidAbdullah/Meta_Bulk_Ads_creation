import { isInvalidScopeError as detectInvalidScope } from './facebook-auth-errors.util';
import { normalizeAuthError } from './auth-error.util';

export { isInvalidScopeError } from './facebook-auth-errors.util';

const REDIRECT_URI_PATTERN = /redirect.?uri|redirect_url/i;
const APP_DOMAIN_PATTERN = /domain.*isn.?t included|app domains/i;
const INSECURE_CONNECTION_PATTERN = /secure connection|isn.?t using a secure/i;
const INSECURE_LOGIN_BLOCKED_PATTERN = /Insecure\+login\+blocked|insecure page|error_code=1349187/i;
const APP_NOT_AVAILABLE_PATTERN = /isn.?t available|supported permission/i;
const INVALID_OAUTH_TOKEN_PATTERN =
  /invalid oauth access token|error validating application|invalid access_token|malformed or has expired/i;

function firebaseCredentialHint(): string {
  const metaAppId = process.env.NEXT_PUBLIC_META_APP_ID?.trim() || 'the configured Meta App ID';
  if (typeof window === 'undefined') {
    return (
      `Check Firebase Console → Authentication → Facebook: ${metaAppId} and its App Secret must match Meta → Settings → Basic exactly.`
    );
  }
  const { protocol, hostname, origin } = window.location;
  const loginUrl = `${origin}/app/login`;
  const domainSteps =
    `Add "${hostname}" to Firebase → Authentication → Authorized domains. ` +
    `In Meta → Facebook Login → Settings, add ${hostname}, meta-bulkads.firebaseapp.com, and ` +
    `https://meta-bulkads.firebaseapp.com/__/auth/handler as a redirect URI. `;

  if (protocol === 'https:') {
    return (
      `Firebase could not verify the Facebook token for ${metaAppId}. ` +
      `Most often the App Secret in Firebase → Authentication → Facebook does not match Meta → Settings → Basic. ` +
      domainSteps +
      `If Meta Developer shows a rate limit, wait until it clears and retry at ${loginUrl}.`
    );
  }

  return (
    `Firebase could not verify the Facebook token. ${domainSteps}` +
    `Use HTTPS for Facebook login: open ${loginUrl.replace(/^http:/, 'https:')} (not ${loginUrl}).`
  );
}

function unauthorizedDomainHint(): string {
  if (typeof window === 'undefined') {
    return 'This domain is not authorized in Firebase Authentication settings.';
  }
  const host = window.location.hostname;
  return (
    `This domain (${host}) is not authorized in Firebase. ` +
    `Add "${host}" under Firebase → Authentication → Settings → Authorized domains, then retry.`
  );
}

/** User-facing message for Firebase / Facebook OAuth failures */
export function parseFacebookAuthError(error: unknown): string {
  const { code, message: rawMessage } = normalizeAuthError(error);

  if (detectInvalidScope(error)) {
    const scopes = rawMessage.match(/invalid scopes?:?\s*([^.]*)/i)?.[1]?.trim();
    return scopes
      ? `Facebook rejected permission(s): ${scopes}. Add them to your Meta app under Facebook Login, or set NEXT_PUBLIC_FACEBOOK_LOGIN_CONFIG_ID for Login for Business.`
      : 'Facebook Login permissions are incorrectly configured. Add pages_read_engagement and ads_management to your Meta app.';
  }

  if (INVALID_OAUTH_TOKEN_PATTERN.test(rawMessage)) {
    return `Facebook rejected the login token. ${firebaseCredentialHint()}`;
  }

  if (REDIRECT_URI_PATTERN.test(rawMessage)) {
    return 'Facebook OAuth redirect URL is not configured correctly.';
  }

  if (APP_DOMAIN_PATTERN.test(rawMessage)) {
    return 'Facebook App Domains are missing required domains.';
  }

  if (APP_NOT_AVAILABLE_PATTERN.test(rawMessage)) {
    return (
      'Facebook Login for Business requires business permissions. In Meta: Facebook Login for Business → ' +
      'Configurations → create a config with pages_show_list, pages_read_engagement, ads_read, ads_management, and business_management, then set NEXT_PUBLIC_FACEBOOK_LOGIN_CONFIG_ID in .env. ' +
      'Or use Connect with access token on Meta connection (no popup).'
    );
  }

  if (INSECURE_LOGIN_BLOCKED_PATTERN.test(rawMessage) || INSECURE_CONNECTION_PATTERN.test(rawMessage)) {
    return (
      'Facebook blocked login from an insecure page. Open this app over HTTPS (your ngrok URL), click Visit Site, ' +
      'then try again — or use Connect with access token below (no Facebook popup).'
    );
  }

  if (code === 'auth/unauthorized-domain') {
    return unauthorizedDomainHint();
  }

  switch (code) {
    case 'auth/popup-closed-by-user':
      return 'Facebook sign-in was cancelled.';
    case 'auth/cancelled-popup-request':
      return 'Sign-in already in progress. Please wait and try again.';
    case 'auth/popup-blocked':
      return 'Popup was blocked. Allow popups for this site and try again.';
    case 'auth/account-exists-with-different-credential':
      return 'An account already exists with the same email using a different sign-in method.';
    case 'auth/operation-not-allowed':
      return 'Facebook sign-in is not enabled. Enable the Facebook provider in Firebase Console.';
    case 'auth/invalid-credential':
    case 'auth/user-disabled':
      return `Invalid Facebook credentials. ${firebaseCredentialHint()}`;
    case 'auth/network-request-failed':
      return 'Network error during Facebook sign-in. Check your connection and retry.';
    default:
      break;
  }

  if (rawMessage && rawMessage !== 'Unknown auth error') {
    return rawMessage;
  }

  return code
    ? `Facebook sign-in failed (${code}). Check Firebase authorized domains and Meta OAuth settings.`
    : 'Facebook sign-in failed. Please try again.';
}
