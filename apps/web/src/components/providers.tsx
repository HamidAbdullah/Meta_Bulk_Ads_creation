'use client';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState } from 'react';
import { ThemeProvider } from '@/components/theme-provider';
import { FirebaseAuthProvider } from '@/components/firebase-auth-provider';

export function Providers({ children }: { children: React.ReactNode }) {
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { staleTime: 30000 } } }));
  return (
    <QueryClientProvider client={client}>
      <FirebaseAuthProvider>
        <ThemeProvider>{children}</ThemeProvider>
      </FirebaseAuthProvider>
    </QueryClientProvider>
  );
}
