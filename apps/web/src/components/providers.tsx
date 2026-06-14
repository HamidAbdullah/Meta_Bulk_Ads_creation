'use client';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { ThemeProvider } from '@/components/theme-provider';
import { FirebaseAuthProvider } from '@/components/firebase-auth-provider';
import { AuthHydration } from '@/components/auth-hydration';
import { Toaster } from '@/components/ui/sonner';
import { registerSessionQueryClient } from '@/lib/session-cleanup';

export function Providers({ children }: { children: React.ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 60_000,
            gcTime: 600_000,
            retry: 1,
            refetchOnWindowFocus: false,
            refetchOnMount: false,
            placeholderData: (previousData: unknown) => previousData,
          },
        },
      }),
  );

  useEffect(() => {
    registerSessionQueryClient(client);
  }, [client]);

  return (
    <QueryClientProvider client={client}>
      <AuthHydration>
        <FirebaseAuthProvider>
          <ThemeProvider>
            {children}
            <Toaster />
          </ThemeProvider>
        </FirebaseAuthProvider>
      </AuthHydration>
    </QueryClientProvider>
  );
}
