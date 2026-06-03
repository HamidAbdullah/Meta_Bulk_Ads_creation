'use client';

import { useEffect } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { getFirebaseAuth, isFirebaseConfigured } from '@/lib/firebase/config';

/**
 * Keeps Firebase auth persistence in sync (browserLocalPersistence).
 * Application session uses JWT from Zustand after POST /auth/facebook.
 */
export function FirebaseAuthProvider({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    if (!isFirebaseConfigured()) return;
    const auth = getFirebaseAuth();
    const unsub = onAuthStateChanged(auth, () => {
      /* Session bridge: app JWT is source of truth for API calls */
    });
    return () => unsub();
  }, []);

  return <>{children}</>;
}
