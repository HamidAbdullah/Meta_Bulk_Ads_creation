'use client';

import { useEffect } from 'react';
import { onIdTokenChanged } from 'firebase/auth';
import { getFirebaseAuth, isFirebaseConfigured } from '@/lib/firebase/config';
import { appPath } from '@/lib/app-path';

/**
 * Keeps Firebase auth persistence in sync (browserLocalPersistence).
 * Application session uses JWT from Zustand after POST /auth/facebook.
 */
export function FirebaseAuthProvider({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    if (!isFirebaseConfigured()) return;
    const auth = getFirebaseAuth();
    const unsub = onIdTokenChanged(auth, async (user) => {
      try {
        if (!user) {
          await fetch(appPath('/api/auth/firebase/session'), { method: 'DELETE' });
          return;
        }

        if (!user.providerData.some((provider) => provider.providerId === 'facebook.com')) {
          await fetch(appPath('/api/auth/firebase/session'), { method: 'DELETE' });
          return;
        }

        const idToken = await user.getIdToken();
        await fetch(appPath('/api/auth/firebase/session'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            idToken,
            fullName: user.displayName,
          }),
        });
      } catch {
        /* The explicit sign-in flow surfaces user-facing errors. */
      }
    });
    return () => unsub();
  }, []);

  return <>{children}</>;
}
