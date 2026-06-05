'use client';

import { useEffect, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { useAuthStore } from '@/stores/auth-store';
import { useMetaStore } from '@/stores/meta-store';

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

const META_QUERY_KEYS = [
  'meta-accounts',
  'meta-status',
  'meta-facebook-accounts',
  'meta-pages',
  'meta-instagram',
  'meta-businesses',
  'dashboard',
  'campaigns',
] as const;

/** Re-sync Meta ad accounts from Facebook on every authenticated app open. */
export function MetaSyncBootstrap() {
  const accessToken = useAuthStore((s) => s.accessToken);
  const setFacebook = useAuthStore((s) => s.setFacebook);
  const setSelectedAccountId = useMetaStore((s) => s.setSelectedAccountId);
  const qc = useQueryClient();
  const ranForToken = useRef<string | null>(null);

  useEffect(() => {
    if (!accessToken || ranForToken.current === accessToken) return;
    ranForToken.current = accessToken;

    const sync = async () => {
      try {
        await api.post('/meta/sync-assets', undefined, accessToken);
      } catch {
        /* No Facebook connection or token expired — still refresh from DB */
      }

      try {
        const [accounts, fbAccounts] = await Promise.all([
          api.get<MetaAccountRow[]>('/meta/accounts', accessToken),
          api.get<FacebookAccountRow[]>('/meta/facebook-accounts', accessToken),
        ]);

        const selected = accounts.find((a) => a.isSelected) ?? accounts[0];
        if (selected) {
          setSelectedAccountId(selected.id);
        } else {
          setSelectedAccountId(null);
        }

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
  }, [accessToken, qc, setFacebook, setSelectedAccountId]);

  return null;
}
