'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { useAuthStore } from '@/stores/auth-store';
import { clearLocalSession } from '@/lib/session-cleanup';
import { api } from '@/lib/api';
import { signOutFirebase } from '@/lib/firebase/facebook-auth';
import { isFirebaseConfigured } from '@/lib/firebase/config';
import { toast } from '@/components/ui/sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { FacebookConnectionCard } from '@/components/meta/facebook-connection-card';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Shield, Trash2 } from 'lucide-react';
import { getDisplayEmail } from '@/lib/display-identity';

export default function SettingsPage() {
  const router = useRouter();
  const { user, refreshToken, facebook } = useAuthStore();
  const authToken = useAuthStore((s) => s.accessToken);

  const { data: fbAccounts = [] } = useQuery({
    queryKey: ['meta-facebook-accounts'],
    queryFn: () =>
      api.get<
        Array<{
          id: string;
          facebookUserId: string;
          name: string | null;
          email: string | null;
          pictureUrl: string | null;
          tokenStatus: string;
          isPrimary: boolean;
          lastSyncedAt: string | null;
        }>
      >('/meta/facebook-accounts', authToken),
    enabled: Boolean(authToken),
  });

  const primaryFb = fbAccounts.find((a) => a.isPrimary) ?? fbAccounts[0];

  const handleLogout = async () => {
    try {
      if (refreshToken) await api.post('/auth/logout', { refreshToken });
    } catch {
      /* ignore */
    }
    if (isFirebaseConfigured()) {
      try {
        await signOutFirebase();
      } catch {
        /* ignore */
      }
    }
    clearLocalSession();
    toast.success('Signed out');
    router.push('/login');
  };

  return (
    <div className="max-w-2xl space-y-8">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Settings</h1>
        <p className="text-muted-foreground text-sm mt-1">Manage your account and connections.</p>
      </div>

      <Tabs defaultValue="profile">
        <TabsList>
          <TabsTrigger value="profile">Profile</TabsTrigger>
          <TabsTrigger value="connections">Connected accounts</TabsTrigger>
          <TabsTrigger value="security">Security</TabsTrigger>
          <TabsTrigger value="notifications">Notifications</TabsTrigger>
          <TabsTrigger value="danger">Danger zone</TabsTrigger>
        </TabsList>

        <TabsContent value="profile" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Profile</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              <div className="flex justify-between py-2 border-b border-border/40">
                <span className="text-muted-foreground">Email</span>
                <span className="font-medium">{getDisplayEmail(user, facebook) ?? user?.email}</span>
              </div>
              {primaryFb && user?.email !== getDisplayEmail(user, facebook) && (
                <div className="flex justify-between py-2 border-b border-border/40">
                  <span className="text-muted-foreground">App login</span>
                  <span className="font-medium text-muted-foreground">{user?.email}</span>
                </div>
              )}
              <div className="flex justify-between py-2 border-b border-border/40">
                <span className="text-muted-foreground">Role</span>
                <span className="font-medium">{user?.roleName}</span>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="connections" className="space-y-4">
          {primaryFb ? (
            <FacebookConnectionCard connection={primaryFb} compact />
          ) : facebook ? (
            <Alert>
              <AlertTitle>Facebook session</AlertTitle>
              <AlertDescription>
                Connected as {facebook.name ?? facebook.email ?? 'Facebook user'}
              </AlertDescription>
            </Alert>
          ) : (
            <Card>
              <CardContent className="py-8 text-center text-sm text-muted-foreground">
                No Facebook account connected.
              </CardContent>
            </Card>
          )}
          <Button asChild variant="outline">
            <Link href="/meta-assets">Manage Meta assets</Link>
          </Button>
        </TabsContent>

        <TabsContent value="security" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Shield className="h-4 w-4" />
                Session & security
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4 text-sm text-muted-foreground">
              <p>
                Sessions persist securely in your browser. Access tokens refresh automatically.
                Only one account can be active at a time.
              </p>
              <Button variant="outline" onClick={handleLogout}>
                Sign out everywhere on this device
              </Button>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="notifications" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Notifications</CardTitle>
            </CardHeader>
            <CardContent className="text-sm text-muted-foreground">
              Email and in-app notifications for upload jobs and Meta sync events are coming soon.
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="danger">
          <Card className="border-destructive/30">
            <CardHeader>
              <CardTitle className="text-destructive flex items-center gap-2 text-base">
                <Trash2 className="h-4 w-4" />
                Danger zone
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <p className="text-sm text-muted-foreground">
                Disconnect Facebook to revoke stored Meta tokens. This does not delete your app
                account.
              </p>
              <Button asChild variant="outline">
                <Link href="/meta-assets">Go to Meta assets to disconnect</Link>
              </Button>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
