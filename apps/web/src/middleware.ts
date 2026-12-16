import { type NextRequest, NextResponse } from 'next/server';
import { FIREBASE_ID_TOKEN_COOKIE } from '@/lib/firebase/session-cookie';

const privateRoutePrefixes = [
  '/dashboard',
  '/settings',
  '/upload-job',
  '/jobs',
];

const authRoutePrefixes = ['/auth/sign-in', '/auth/sign-up', '/auth/forgot-password', '/login'];

function matchesPrefix(pathname: string, prefixes: string[]) {
  return prefixes.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

function tokenHasTimeLeft(token: string) {
  const [, payload] = token.split('.');
  if (!payload) return false;

  try {
    const normalized = payload.replace(/-/g, '+').replace(/_/g, '/');
    const padded = normalized.padEnd(normalized.length + ((4 - (normalized.length % 4)) % 4), '=');
    const decoded = JSON.parse(atob(padded)) as {
      exp?: number;
    };
    return typeof decoded.exp === 'number' && decoded.exp > Math.floor(Date.now() / 1000);
  } catch {
    return false;
  }
}

function clearExpiredSession(response: NextResponse) {
  response.cookies.set(FIREBASE_ID_TOKEN_COOKIE, '', {
    path: '/',
    maxAge: 0,
  });
  return response;
}

export function middleware(request: NextRequest) {
  const pathname = request.nextUrl.pathname;
  const firebaseToken = request.cookies.get(FIREBASE_ID_TOKEN_COOKIE)?.value;
  const hasFirebaseSession = Boolean(firebaseToken && tokenHasTimeLeft(firebaseToken));

  if (hasFirebaseSession && matchesPrefix(pathname, authRoutePrefixes)) {
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = '/dashboard';
    redirectUrl.search = '';
    return NextResponse.redirect(redirectUrl);
  }

  if (!hasFirebaseSession && matchesPrefix(pathname, privateRoutePrefixes)) {
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = '/auth/sign-in';
    redirectUrl.searchParams.set('redirectTo', `${pathname}${request.nextUrl.search}`);
    const response = NextResponse.redirect(redirectUrl);
    return firebaseToken ? clearExpiredSession(response) : response;
  }

  const response = NextResponse.next();
  return firebaseToken && !hasFirebaseSession ? clearExpiredSession(response) : response;
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)',
  ],
};
