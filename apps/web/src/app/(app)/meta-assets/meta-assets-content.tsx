'use client';

import { useState, useEffect } from 'react';
import { useSearchParams } from 'next/navigation';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Building2,
  Facebook,
  Instagram,
  LayoutGrid,
  RefreshCw,
  Briefcase,
} from 'lucide-react';
import { api } from '@/lib/api';
import { useAuthStore } from '@/stores/auth-store';
import { toast } from '@/components/ui/sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { AdAccountSelector } from '@/components/meta/ad-account-selector';
import { FacebookConnectionCard } from '@/components/meta/facebook-connection-card';
import { ManualTokenConnect } from '@/components/meta/manual-token-connect';
import {
  MetaSyncProgress,
  buildSyncStepsFromResult,
} from '@/components/meta/meta-sync-progress';

export default function MetaAssetsContent() {
  const authToken = useAuthStore((s) => s.accessToken);
  const searchParams = useSearchParams();
  const qc = useQueryClient();
  const welcome = searchParams.get('welcome') === '1';
  const [syncSteps, setSyncSteps] = useState<ReturnType<typeof buildSyncStepsFromResult>>();

  const { data: status, isLoading: statusLoading } = useQuery({
    queryKey: ['meta-status'],
    queryFn: () =>
      api.get<{
        connection?: {
          facebook?: { needsReconnect?: boolean };
        };
      }>('/meta/status', authToken),
    enabled: Boolean(authToken),
  });

  const { data: fbAccounts = [], isLoading: fbLoading } = useQuery({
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

  const { data: accounts = [], isLoading: accountsLoading } = useQuery({
    queryKey: ['meta-accounts'],
    queryFn: () =>
      api.get<
        Array<{ id: string; accountName: string | null; metaAccountId: string; isSelected?: boolean }>
      >('/meta/accounts', authToken),
    enabled: Boolean(authToken),
    staleTime: 0,
  });

  const { data: pages = [] } = useQuery({
    queryKey: ['meta-pages'],
    queryFn: () =>
      api.get<Array<{ id: string; pageId: string; name: string | null; isSelected: boolean }>>(
        '/meta/pages',
        authToken,
      ),
    enabled: Boolean(authToken),
  });

  const { data: instagram = [] } = useQuery({
    queryKey: ['meta-instagram'],
    queryFn: () =>
      api.get<
        Array<{ id: string; instagramId: string; username: string | null; isSelected: boolean }>
      >('/meta/instagram', authToken),
    enabled: Boolean(authToken),
  });

  const { data: businesses = [] } = useQuery({
    queryKey: ['meta-businesses'],
    queryFn: () =>
      api.get<Array<{ id: string; businessId: string; name: string | null }>>(
        '/meta/businesses',
        authToken,
      ),
    enabled: Boolean(authToken),
  });

  const syncAssets = useMutation({
    mutationFn: () =>
      api.post<{
        adAccountCount: number;
        pageCount: number;
        instagramCount: number;
        businessCount: number;
        warnings: string[];
      }>('/meta/sync-assets', undefined, authToken),
    onMutate: () => setSyncSteps(undefined),
    onSuccess: (result) => {
      setSyncSteps(buildSyncStepsFromResult(result));
      if (result.warnings?.length) {
        toast.warning(result.warnings[0]);
      } else {
        toast.success(`Synced ${result.adAccountCount} ad account(s)`);
      }
      qc.invalidateQueries();
    },
    onError: (err) => toast.error(err instanceof Error ? err.message : 'Sync failed'),
  });

  const primaryFb = fbAccounts.find((a) => a.isPrimary) ?? fbAccounts[0];

  // Keep sidebar Facebook avatar in sync when viewing Meta assets
  useEffect(() => {
    if (primaryFb) {
      useAuthStore.getState().setFacebook({
        id: primaryFb.id,
        name: primaryFb.name,
        email: primaryFb.email,
        pictureUrl: primaryFb.pictureUrl,
      });
    }
  }, [primaryFb?.id, primaryFb?.name, primaryFb?.email, primaryFb?.pictureUrl]);

  return (
    <div className="space-y-8 max-w-4xl">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Meta assets</h1>
          <p className="text-muted-foreground text-sm mt-1">
            Manage Facebook connection, ad accounts, pages, and Instagram.
          </p>
        </div>
        <Button
          onClick={() => syncAssets.mutate()}
          disabled={syncAssets.isPending || !primaryFb}
          className="bg-[#1877F2] hover:bg-[#166fe0]"
        >
          <RefreshCw className={`h-4 w-4 mr-2 ${syncAssets.isPending ? 'animate-spin' : ''}`} />
          Refresh assets
        </Button>
      </div>

      {welcome && (
        <p className="text-sm text-muted-foreground rounded-lg border bg-muted/30 px-4 py-3">
          Welcome! Select an ad account below, then create campaigns or start a bulk upload.
        </p>
      )}

      {(syncAssets.isPending || syncSteps) && (
        <MetaSyncProgress active={syncAssets.isPending} completedSteps={syncSteps} />
      )}

      <Tabs defaultValue="facebook" className="w-full">
        <TabsList className="grid w-full grid-cols-2 sm:grid-cols-4">
          <TabsTrigger value="facebook">Facebook</TabsTrigger>
          <TabsTrigger value="token">Access token</TabsTrigger>
          <TabsTrigger value="accounts">Ad accounts</TabsTrigger>
          <TabsTrigger value="assets">Pages & IG</TabsTrigger>
        </TabsList>

        <TabsContent value="facebook" className="space-y-4">
          {fbLoading || statusLoading ? (
            <Skeleton className="h-40 w-full" />
          ) : primaryFb ? (
            <FacebookConnectionCard connection={primaryFb} />
          ) : (
            <Card>
              <CardContent className="py-10 text-center text-sm text-muted-foreground">
                <Facebook className="h-8 w-8 mx-auto mb-3 text-[#1877F2]" />
                No Facebook account connected. Sign in with Facebook from the login page.
              </CardContent>
            </Card>
          )}
        </TabsContent>

        <TabsContent value="token">
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Connect with access token</CardTitle>
              <p className="text-sm text-muted-foreground font-normal">
                For agencies and power users — paste a User access token from Graph API Explorer.
              </p>
            </CardHeader>
            <CardContent>
              <ManualTokenConnect
                authToken={authToken}
                onMessage={(msg, isError) => (isError ? toast.error(msg) : toast.success(msg))}
              />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="accounts">
          <Card>
            <CardHeader>
              <CardTitle className="text-lg flex items-center gap-2">
                <Building2 className="h-4 w-4" />
                Ad accounts
              </CardTitle>
            </CardHeader>
            <CardContent>
              {accountsLoading ? (
                <Skeleton className="h-24 w-full" />
              ) : (
                <AdAccountSelector
                  accounts={accounts}
                  onSelected={() => toast.success('Ad account selected')}
                />
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="assets" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-lg flex items-center gap-2">
                <LayoutGrid className="h-4 w-4" />
                Facebook Pages
              </CardTitle>
            </CardHeader>
            <CardContent>
              {pages.length === 0 ? (
                <p className="text-sm text-muted-foreground">No pages synced yet.</p>
              ) : (
                <ul className="space-y-2">
                  {pages.map((p) => (
                    <li
                      key={p.id}
                      className="flex justify-between text-sm border rounded-lg px-3 py-2"
                    >
                      <span>{p.name ?? p.pageId}</span>
                      {p.isSelected && (
                        <span className="text-xs text-[#1877F2] font-medium">Selected</span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-lg flex items-center gap-2">
                <Instagram className="h-4 w-4" />
                Instagram accounts
              </CardTitle>
            </CardHeader>
            <CardContent>
              {instagram.length === 0 ? (
                <p className="text-sm text-muted-foreground">No Instagram accounts linked.</p>
              ) : (
                <ul className="space-y-2">
                  {instagram.map((ig) => (
                    <li key={ig.id} className="text-sm border rounded-lg px-3 py-2">
                      @{ig.username ?? ig.instagramId}
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-lg flex items-center gap-2">
                <Briefcase className="h-4 w-4" />
                Business Managers
              </CardTitle>
            </CardHeader>
            <CardContent>
              {businesses.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No Business Managers synced. Click Refresh assets after connecting Facebook.
                </p>
              ) : (
                <ul className="space-y-2">
                  {businesses.map((b) => (
                    <li key={b.id} className="text-sm border rounded-lg px-3 py-2">
                      {b.name ?? b.businessId}
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {status?.connection?.facebook?.needsReconnect && (
        <p className="text-sm text-amber-700 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 rounded-lg px-4 py-3">
          Your Facebook authorization may have expired. Use Switch Facebook account to reconnect.
        </p>
      )}
    </div>
  );
}
