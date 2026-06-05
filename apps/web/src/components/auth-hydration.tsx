'use client';

import { useEffect } from 'react';
import { useAuthStore, subscribeAuthTabSync } from '@/stores/auth-store';
import { api } from '@/lib/api';

type FacebookAccountRow = {
  id: string;
  name: string | null;
  email: string | null;
  pictureUrl: string | null;
  isPrimary: boolean;
};

async function refreshFacebookSession(accessToken: string): Promise<void> {
  const { setFacebook } = useAuthStore.getState();
  try {
    const accounts = await api.get<FacebookAccountRow[]>('/meta/facebook-accounts', accessToken);
    const primary = accounts.find((a) => a.isPrimary) ?? accounts[0];
    if (primary) {
      setFacebook({
        id: primary.id,
        name: primary.name,
        email: primary.email,
        pictureUrl: primary.pictureUrl,
      });
    } else {
      setFacebook(null);
    }
  } catch {
    setFacebook(null);
  }
}

export function AuthHydration({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    return subscribeAuthTabSync(() => {
      void useAuthStore.persist.rehydrate();
    });
  }, []);

  useEffect(() => {
    const hydrate = async () => {
      if (!useAuthStore.persist.hasHydrated()) {
        await new Promise<void>((resolve) => {
          useAuthStore.persist.onFinishHydration(() => resolve());
        });
      }
      const { accessToken } = useAuthStore.getState();
      if (accessToken) {
        await refreshFacebookSession(accessToken);
      }
    };
    void hydrate();
  }, []);

  return <>{children}</>;
}
