'use client';

import Link from 'next/link';
import { useAuthStore } from '@/stores/auth-store';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';

export default function SettingsPage() {
  const user = useAuthStore((s) => s.user);

  return (
    <div className="max-w-xl space-y-6">
      <h1 className="text-3xl font-bold">Settings</h1>
      <Card>
        <CardHeader><CardTitle>Profile</CardTitle></CardHeader>
        <CardContent className="space-y-2 text-sm">
          <p>Email: {user?.email}</p>
          <p>Role: {user?.roleName}</p>
          <p>Permissions: {user?.permissions.length}</p>
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>Meta & Facebook</CardTitle></CardHeader>
        <CardContent className="space-y-3 text-sm text-muted-foreground">
          <p>Manage Facebook login, ad accounts, Pages, and Instagram from the connection hub.</p>
          <Button asChild variant="outline">
            <Link href="/connect-meta">Open Meta connection</Link>
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
