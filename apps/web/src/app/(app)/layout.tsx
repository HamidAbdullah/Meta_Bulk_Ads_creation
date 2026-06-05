'use client';

import { AuthGuard } from '@/components/auth-guard';
import { AppShell } from '@/components/layout/app-shell';
import { MetaSyncBootstrap } from '@/components/meta/meta-sync-bootstrap';

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthGuard>
      <MetaSyncBootstrap />
      <AppShell>{children}</AppShell>
    </AuthGuard>
  );
}
