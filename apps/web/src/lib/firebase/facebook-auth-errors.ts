import { FirebaseError } from 'firebase/app';
import { isInvalidScopeError as detectInvalidScope } from './facebook-auth-errors.util';

export { isInvalidScopeError } from './facebook-auth-errors.util';

const REDIRECT_URI_PATTERN = /redirect.?uri|redirect_url/i;
const APP_DOMAIN_PATTERN = /domain.*isn.?t included|app domains/i;
const INSECURE_CONNECTION_PATTERN = /secure connection|isn.?t using a secure/i;
const INSECURE_LOGIN_BLOCKED_PATTERN = /Insecure\+login\+blocked|insecure page|error_code=1349187/i;
const APP_NOT_AVAILABLE_PATTERN = /isn.?t available|supported permission/i;

/** User-facing message for Firebase / Facebook OAuth failures */
export function parseFacebookAuthError(error: unknown): string {
  const rawMessage =
    error instanceof FirebaseError
      ? error.message
      : error instanceof Error
        ? error.message
        : '';

  if (detectInvalidScope(error)) {
    return 'Facebook Login permissions are incorrectly configured. Please contact support.';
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
      'Configurations → create a config with pages_show_list + ads_read, then set NEXT_PUBLIC_FACEBOOK_LOGIN_CONFIG_ID in .env. ' +
      'Or use Connect with access token on Meta connection (no popup).'
    );
  }

  if (INSECURE_LOGIN_BLOCKED_PATTERN.test(rawMessage) || INSECURE_CONNECTION_PATTERN.test(rawMessage)) {
    return (
      'Facebook blocked login from an insecure page. Open this app over HTTPS (your ngrok URL), click Visit Site, ' +
      'then try again — or use Connect with access token below (no Facebook popup).'
    );
  }

  if (error instanceof FirebaseError) {
    switch (error.code) {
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
      case 'auth/unauthorized-domain':
        return 'This domain is not authorized in Firebase Authentication settings.';
      case 'auth/invalid-credential':
      case 'auth/user-disabled':
        return 'Invalid Facebook credentials. Try again or reconnect in Meta settings.';
      default:
        return error.message || 'Facebook sign-in failed.';
    }
  }

  if (error instanceof Error) {
    return error.message;
  }

  return 'Facebook sign-in failed. Please try again.';
}
