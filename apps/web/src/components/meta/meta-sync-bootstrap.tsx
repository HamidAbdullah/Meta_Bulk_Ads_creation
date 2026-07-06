'use client';

import { useEffect, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { useAuthStore } from '@/stores/auth-store';
import { queryKeys, isAccountScopedQueryKey } from '@/lib/query-keys';

const META_SYNC_SESSION_KEY = 'meta-sync-session';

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
      try {
        const status = await api.get<{
          needsReconnect?: boolean;
          connection?: { facebook?: { id: string; name: string | null; email: string | null; pictureUrl: string | null } | null };
        }>('/meta/status', accessToken);

        if (status.connection?.facebook) {
          const fb = status.connection.facebook;
          setFacebook({
            id: fb.id,
            name: fb.name,
            email: fb.email,
            pictureUrl: fb.pictureUrl,
          });
        }

        if (!status.needsReconnect && !alreadySynced) {
          try {
            await api.post('/meta/sync-assets', undefined, accessToken);
          } catch {
            /* token may be stale — status already reflects needsReconnect */
          }
          sessionStorage.setItem(sessionKey, '1');
        }
      } catch {
        /* not connected yet */
      }

      qc.removeQueries({
        predicate: (q) => isAccountScopedQueryKey(q.queryKey),
      });
      await Promise.all([
        qc.invalidateQueries({ queryKey: queryKeys.metaAccounts() }),
        qc.invalidateQueries({ queryKey: queryKeys.metaStatus() }),
        qc.invalidateQueries({ queryKey: ['meta-facebook-accounts'] }),
      ]);
    };

    void sync();
  }, [accessToken, qc, setFacebook]);

  return null;
}
