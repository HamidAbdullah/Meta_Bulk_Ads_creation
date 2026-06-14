'use client';

import { useEffect, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { useAuthStore } from '@/stores/auth-store';

type MetaAccountRow = {
  id: string;
  metaAccountId: string;
  accountName: string | null;
  isSelected?: boolean;
};

type FacebookAccountRow = {
  id: string;
  name: string | null;
  email: string | null;
  pictureUrl: string | null;
  isPrimary: boolean;
};

const META_SYNC_SESSION_KEY = 'meta-sync-session';
const META_QUERY_KEYS = ['meta-accounts', 'meta-status'] as const;

/** Re-sync Meta ad accounts once per browser session — avoids refetch storms on tab switch. */
export function MetaSyncBootstrap() {
  const accessToken = useAuthStore((s) => s.accessToken);
  const setFacebook = useAuthStore((s) => s.setFacebook);
  const qc = useQueryClient();
  const ranForToken = useRef<string | null>(null);

  useEffect(() => {
    if (!accessToken || ranForToken.current === accessToken) return;
    ranForToken.current = accessToken;

    const sessionKey = `${META_SYNC_SESSION_KEY}:${accessToken.slice(-12)}`;
    const alreadySynced = typeof window !== 'undefined' && sessionStorage.getItem(sessionKey) === '1';

    const sync = async () => {
      if (!alreadySynced) {
        try {
          await api.post('/meta/sync-assets', undefined, accessToken);
        } catch {
          /* No Facebook connection or token expired — still refresh from DB */
        }
        sessionStorage.setItem(sessionKey, '1');
      }

      try {
        const [, fbAccounts] = await Promise.all([
          api.get<MetaAccountRow[]>('/meta/accounts', accessToken),
          api.get<FacebookAccountRow[]>('/meta/facebook-accounts', accessToken),
        ]);

        const primaryFb = fbAccounts.find((a) => a.isPrimary) ?? fbAccounts[0];
        if (primaryFb) {
          setFacebook({
            id: primaryFb.id,
            name: primaryFb.name,
            email: primaryFb.email,
            pictureUrl: primaryFb.pictureUrl,
          });
        }
      } catch {
        /* ignore */
      }

      await Promise.all(
        META_QUERY_KEYS.map((key) => qc.invalidateQueries({ queryKey: [key] })),
      );
    };

    void sync();
  }, [accessToken, qc, setFacebook]);

  return null;
}
