'use client';

import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { useAuthStore } from '@/stores/auth-store';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

export default function ConnectMetaPage() {
  const authToken = useAuthStore((s) => s.accessToken);
  const qc = useQueryClient();
  const [accessToken, setAccessToken] = useState('');
  const [adAccountId, setAdAccountId] = useState('');
  const [connectError, setConnectError] = useState('');
  const [connectSuccess, setConnectSuccess] = useState('');

  const { data: status } = useQuery({
    queryKey: ['meta-status'],
    queryFn: () =>
      api.get<{
        mockMeta: boolean;
        oauthAvailable: boolean;
        systemTokenMode: boolean;
        instagram?: { ready: boolean; instagramUserId: string | null };
      }>('/meta/status', authToken),
    retry: 2,
    retryDelay: 1500,
  });

  const { data: accounts, isError: accountsError, refetch: refetchAccounts } = useQuery({
    queryKey: ['meta-accounts'],
    queryFn: () => api.get<{ id: string; accountName: string; metaAccountId: string }[]>('/meta/accounts', authToken),
    retry: 2,
    retryDelay: 1500,
  });

  const connectOAuth = useMutation({
    mutationFn: async () => {
      const { url } = await api.get<{ url: string; state: string }>('/meta/connect-url', authToken);
      window.location.href = url;
    },
    onError: (e: Error) => setConnectError(e.message),
  });

  const connectToken = useMutation({
    mutationFn: () =>
      api.post<{ connected: number }>(
        '/meta/connect-token',
        {
          accessToken: accessToken.trim(),
          ...(adAccountId.trim() ? { adAccountId: adAccountId.trim() } : {}),
        },
        authToken,
      ),
    onSuccess: (res) => {
      setConnectError('');
      setConnectSuccess(`Connected ${res.connected} ad account(s). Sync campaigns below.`);
      setAccessToken('');
      qc.invalidateQueries({ queryKey: ['meta-accounts'] });
    },
    onError: (e: Error) => {
      setConnectSuccess('');
      setConnectError(e.message);
    },
  });

  const syncCampaigns = useMutation({
    mutationFn: (accountId: string) =>
      api.post(`/meta/accounts/${accountId}/sync-campaigns`, undefined, authToken),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['meta-accounts'] });
      setConnectSuccess('Campaigns synced. Use New Upload to select campaign & ad set.');
    },
  });

  const syncAdSets = useMutation({
    mutationFn: async ({ accountId, campaignId }: { accountId: string; campaignId: string }) => {
      await api.post(`/meta/accounts/${accountId}/sync-ad-sets/${campaignId}`, undefined, authToken);
    },
    onSuccess: () => setConnectSuccess('Ad sets synced for campaign.'),
  });

  return (
    <div className="space-y-6 max-w-2xl">
      <h1 className="text-3xl font-bold">Connect Meta Account</h1>

      {status?.systemTokenMode ? (
        <div className="rounded-md border border-green-200 bg-green-50 p-4 text-sm text-green-900">
          <strong>System User token active.</strong> Ad accounts are loaded from Meta for every account this
          token can access. API calls use{' '}
          <code className="text-xs">META_SYSTEM_USER_ACCESS_TOKEN</code> from your server{' '}
          <code className="text-xs">.env</code>.
          {status.instagram?.ready && (
            <span className="block mt-1">Instagram ID configured (ID: {status.instagram.instagramUserId}).</span>
          )}
        </div>
      ) : status?.mockMeta ? (
        <div className="rounded-md border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <strong>Demo mode active.</strong> Set <code className="text-xs">MOCK_META=false</code> in{' '}
          <code className="text-xs">.env</code> and restart the API to use a real Meta account.
        </div>
      ) : (
        <div className="rounded-md border border-green-200 bg-green-50 p-4 text-sm text-green-900">
          <strong>Real Meta API enabled.</strong> Connect with your access token, system user token in{' '}
          <code className="text-xs">.env</code>, or OAuth below.
        </div>
      )}

      {!status?.systemTokenMode && (
      <>
      <Card>
        <CardHeader>
          <CardTitle>Connect with Access Token (testing)</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Paste a User access token from{' '}
            <a
              href="https://developers.facebook.com/tools/explorer/"
              target="_blank"
              rel="noopener noreferrer"
              className="text-primary underline"
            >
              Meta Graph API Explorer
            </a>
            . Required permissions: <code className="text-xs">ads_management</code>,{' '}
            <code className="text-xs">ads_read</code>, <code className="text-xs">business_management</code>.
          </p>
          <div>
            <Label htmlFor="token">Access Token</Label>
            <Input
              id="token"
              type="password"
              placeholder="EAAxxxx..."
              value={accessToken}
              onChange={(e) => setAccessToken(e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="act">Ad Account ID (optional)</Label>
            <Input
              id="act"
              placeholder="1234567890"
              value={adAccountId}
              onChange={(e) => setAdAccountId(e.target.value)}
            />
            <p className="text-xs text-muted-foreground mt-1">
              Leave empty to import all ad accounts this token can access.
            </p>
          </div>
          <Button
            onClick={() => connectToken.mutate()}
            disabled={!accessToken.trim() || connectToken.isPending}
          >
            {connectToken.isPending ? 'Connecting...' : 'Connect with Token'}
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Connect with Meta (OAuth)</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Requires <code className="text-xs">META_APP_ID</code> and{' '}
            <code className="text-xs">META_APP_SECRET</code> in <code className="text-xs">apps/api/.env</code>.
            {status && !status.oauthAvailable && (
              <span className="block mt-1 text-amber-700">OAuth is not configured yet.</span>
            )}
          </p>
          <Button
            onClick={() => connectOAuth.mutate()}
            disabled={connectOAuth.isPending || !status?.oauthAvailable}
            variant="outline"
          >
            Connect with Meta Login
          </Button>
        </CardContent>
      </Card>
      </>
      )}

      {connectError && <p className="text-sm text-destructive">{connectError}</p>}
      {accountsError && (
        <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          Could not reach the API. If you just saved code, wait for the API to restart in the terminal
          then <button type="button" className="underline" onClick={() => refetchAccounts()}>retry</button>.
        </div>
      )}
      {connectSuccess && <p className="text-sm text-green-700">{connectSuccess}</p>}

      <Card>
        <CardHeader>
          <CardTitle>Connected Accounts</CardTitle>
        </CardHeader>
        <CardContent>
          {!accounts?.length ? (
            <p className="text-muted-foreground text-sm">No accounts connected yet.</p>
          ) : (
            <ul className="space-y-3">
              {accounts.map((a) => (
                <li key={a.id} className="border rounded-md p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="font-medium">{a.accountName ?? a.metaAccountId}</p>
                      <p className="text-xs text-muted-foreground">ID: {a.metaAccountId}</p>
                    </div>
                    <Button size="sm" variant="outline" onClick={() => syncCampaigns.mutate(a.id)}>
                      Sync Campaigns
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <p className="text-xs text-muted-foreground">
        Full setup guide: <code>docs/META_SETUP.md</code> in the project repo.
      </p>
    </div>
  );
}
