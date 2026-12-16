'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuthStore } from '@/stores/auth-store';
import { Skeleton } from '@/components/ui/skeleton';

export function AuthGuard({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const accessToken = useAuthStore((s) => s.accessToken);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const finish = () => setReady(true);
    if (useAuthStore.persist.hasHydrated()) {
      finish();
    } else {
      return useAuthStore.persist.onFinishHydration(finish);
    }
  }, []);

  useEffect(() => {
    if (ready && !accessToken) {
      router.replace('/auth/sign-in');
    }
  }, [ready, accessToken, router]);

  if (!ready) {
    return (
      <div className="min-h-screen flex items-center justify-center p-8">
        <div className="space-y-3 w-full max-w-md">
          <Skeleton className="h-8 w-48" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-32 w-full" />
        </div>
      </div>
    );
  }

  if (!accessToken) return null;

  return <>{children}</>;
}
