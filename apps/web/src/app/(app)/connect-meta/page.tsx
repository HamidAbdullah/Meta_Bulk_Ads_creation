'use client';

import { useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { useAuthStore } from '@/stores/auth-store';
import { signInWithFacebookPopup, FacebookAuthError } from '@/lib/firebase/facebook-auth';
import { authenticateWithBackend } from '@/lib/auth/facebook-session';
import { isFirebaseConfigured } from '@/lib/firebase/config';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { MetaAccountSwitcher } from '@/components/meta/meta-account-switcher';
import { ManualTokenConnect } from '@/components/meta/manual-token-connect';
import { FacebookAccountsList } from '@/components/meta/facebook-accounts-list';
import { MetaAppCredentials } from '@/components/meta/meta-app-credentials';

export default function ConnectMetaPage() {
  const authToken = useAuthStore((s) => s.accessToken);
  const setAuth = useAuthStore((s) => s.setAuth);
  const qc = useQueryClient();
  const searchParams = useSearchParams();
  const [message, setMessage] = useState('');
  const [messageIsError, setMessageIsError] = useState(false);
  const [isHttpsPage, setIsHttpsPage] = useState(false);

  const showMessage = (msg: string, isError = false) => {
    setMessage(msg);
    setMessageIsError(isError);
  };

  useEffect(() => {
    setIsHttpsPage(window.location.protocol === 'https:');
  }, []);

  useEffect(() => {
    if (searchParams.get('success') === '1') {
      showMessage('Facebook connected successfully. Your assets have been synced.');
      qc.invalidateQueries({ queryKey: ['meta-accounts'] });
      qc.invalidateQueries({ queryKey: ['meta-status'] });
    }
  }, [searchParams, qc]);

  const { data: status } = useQuery({
    queryKey: ['meta-status'],
    queryFn: () =>
      api.get<{
        mockMeta: boolean;
        oauthAvailable: boolean;
        systemTokenMode: boolean;
        needsReconnect?: boolean;
        connection?: {
          facebook?: {
            name?: string;
            email?: string;
            pictureUrl?: string;
            tokenStatus?: string;
            needsReconnect?: boolean;
          };
          selectedAdAccount?: { accountName?: string; metaAccountId: string };
        };
      }>('/meta/status', authToken),
    enabled: Boolean(authToken),
  });

  const { data: pages = [] } = useQuery({
    queryKey: ['meta-pages'],
    queryFn: () =>
      api.get<Array<{ id: string; pageId: string; name: string | null; isSelected: boolean }>>(
        '/meta/pages',
        authToken,
      ),
    enabled: Boolean(authToken) && !status?.systemTokenMode,
  });

  const { data: instagram = [] } = useQuery({
    queryKey: ['meta-instagram'],
    queryFn: () =>
      api.get<
        Array<{ id: string; instagramId: string; username: string | null; isSelected: boolean }>
      >('/meta/instagram', authToken),
    enabled: Boolean(authToken) && !status?.systemTokenMode,
  });

  const { data: accounts } = useQuery({
    queryKey: ['meta-accounts'],
    queryFn: () =>
      api.get<{ id: string; accountName: string; metaAccountId: string }[]>(
        '/meta/accounts',
        authToken,
      ),
    enabled: Boolean(authToken),
  });

  const reconnect = useMutation({
    mutationFn: async () => {
      if (window.location.protocol !== 'https:') {
        throw new FacebookAuthError(
          'Facebook login requires HTTPS. Open your ngrok URL (https://….ngrok-free.app/connect-meta) or use Connect with access token.',
        );
      }
      if (!isFirebaseConfigured()) {
        throw new Error('Firebase is not configured');
      }
      const fb = await signInWithFacebookPopup();
      const session = await authenticateWithBackend(fb, authToken);
      setAuth({
        accessToken: session.accessToken,
        refreshToken: session.refreshToken,
        user: session.user,
      });
    },
    onSuccess: () => {
      setMessage('Facebook reconnected. Assets synced.');
      qc.invalidateQueries({ queryKey: ['meta-accounts'] });
      qc.invalidateQueries({ queryKey: ['meta-status'] });
      qc.invalidateQueries({ queryKey: ['meta-pages'] });
      qc.invalidateQueries({ queryKey: ['meta-instagram'] });
      qc.invalidateQueries({ queryKey: ['meta-facebook-accounts'] });
    },
    onError: (err) => {
      const msg =
        err instanceof FacebookAuthError
          ? err.message
          : err instanceof Error
            ? err.message
            : 'Facebook reconnect failed';
      showMessage(msg, true);
    },
  });

  const syncAssets = useMutation({
    mutationFn: () => api.post('/meta/sync-assets', undefined, authToken),
    onSuccess: () => {
      setMessage('Assets refreshed from Meta.');
      qc.invalidateQueries({ queryKey: ['meta-accounts'] });
      qc.invalidateQueries({ queryKey: ['meta-pages'] });
      qc.invalidateQueries({ queryKey: ['meta-instagram'] });
    },
  });

  const selectPage = useMutation({
    mutationFn: (pageId: string) => {
      const selected = accounts?.find((a) => (a as { isSelected?: boolean }).isSelected) ?? accounts?.[0];
      if (!selected) throw new Error('Select an ad account first');
      return api.post('/meta/select-account', { metaAccountId: selected.id, pageId }, authToken);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['meta-pages'] });
      qc.invalidateQueries({ queryKey: ['meta-instagram'] });
      setMessage('Page selected for creatives.');
    },
  });

  const fb = status?.connection?.facebook;

  return (
    <div className="space-y-6 max-w-3xl">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold">Meta connection</h1>
          <p className="text-muted-foreground text-sm mt-1">
            Use Facebook login or paste an access token to connect other Meta ad accounts.
          </p>
        </div>
        {!status?.systemTokenMode && accounts?.length ? <MetaAccountSwitcher /> : null}
      </div>

      {message && (
        <div
          className={
            messageIsError
              ? 'rounded-md border border-red-200 bg-red-50 dark:bg-red-950/30 p-3 text-sm text-red-800 dark:text-red-200'
              : 'rounded-md border border-green-200 bg-green-50 dark:bg-green-950/30 p-3 text-sm text-green-800 dark:text-green-200'
          }
        >
          {message}
        </div>
      )}

      {status?.needsReconnect && (
        <div className="rounded-md border border-amber-200 bg-amber-50 dark:bg-amber-950/30 p-4 text-sm">
          <strong>Authorization expired.</strong> Reconnect Facebook to restore access.
          <Button className="mt-3" size="sm" onClick={() => reconnect.mutate()} disabled={reconnect.isPending}>
            Reconnect Facebook
          </Button>
        </div>
      )}

      {status?.systemTokenMode ? (
        <div className="rounded-md border border-blue-200 bg-blue-50 p-4 text-sm text-blue-900">
          <strong>System User token active.</strong> API calls use the server token. You can still add your
          own App ID/Secret and User access token below to sync other accounts.
        </div>
      ) : status?.mockMeta ? (
        <div className="rounded-md border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <strong>Demo mode.</strong> Set MOCK_META=false for real Facebook OAuth.
        </div>
      ) : null}

      <MetaAppCredentials authToken={authToken} onMessage={showMessage} />

      <ManualTokenConnect
        authToken={authToken}
        onMessage={showMessage}
        disabled={status?.mockMeta}
      />

      <FacebookAccountsList authToken={authToken} onMessage={showMessage} />

      <Card>
        <CardHeader>
          <CardTitle>Facebook account</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {fb ? (
            <div className="flex items-center gap-4">
              {fb.pictureUrl && (
                <img src={fb.pictureUrl} alt="" className="h-12 w-12 rounded-full" />
              )}
              <div>
                <p className="font-medium">{fb.name ?? 'Connected'}</p>
                {fb.email && <p className="text-sm text-muted-foreground">{fb.email}</p>}
                <p className="text-xs text-muted-foreground capitalize">
                  Status: {fb.tokenStatus?.toLowerCase() ?? 'active'}
                </p>
              </div>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              Not connected. Use Continue with Facebook on the login page.
            </p>
          )}
          {!isHttpsPage && (
            <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-md p-2">
              Facebook login only works on <strong>HTTPS</strong>. Use your ngrok URL, or skip OAuth and use{' '}
              <strong>Connect with access token</strong> above.
            </p>
          )}
          {isHttpsPage && !process.env.NEXT_PUBLIC_FACEBOOK_LOGIN_CONFIG_ID && (
            <p className="text-xs text-muted-foreground border rounded-md p-2">
              If Facebook shows &quot;needs at least one supported permission&quot;, create a{' '}
              <strong>Facebook Login for Business</strong> configuration in Meta and set{' '}
              <code className="text-xs">NEXT_PUBLIC_FACEBOOK_LOGIN_CONFIG_ID</code> in .env (see docs/META_SETUP.md).
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <Button
              className="bg-[#1877F2] hover:bg-[#166fe5] text-white"
              onClick={() => reconnect.mutate()}
              disabled={reconnect.isPending || !isHttpsPage}
            >
              {reconnect.isPending
                ? 'Connecting…'
                : fb
                  ? 'Switch Facebook account'
                  : 'Connect with Facebook'}
            </Button>
            {fb && (
              <Button variant="outline" onClick={() => syncAssets.mutate()} disabled={syncAssets.isPending}>
                {syncAssets.isPending ? 'Refreshing…' : 'Refresh assets'}
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Ad accounts</CardTitle>
        </CardHeader>
        <CardContent>
          {!accounts?.length ? (
            <p className="text-sm text-muted-foreground">No ad accounts yet.</p>
          ) : (
            <ul className="space-y-2">
              {accounts.map((a) => (
                <li key={a.id} className="text-sm border rounded-md px-3 py-2">
                  <span className="font-medium">{a.accountName ?? a.metaAccountId}</span>
                  <span className="text-muted-foreground ml-2">({a.metaAccountId})</span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {!status?.systemTokenMode && (
        <>
          <Card>
            <CardHeader>
              <CardTitle>Facebook Pages</CardTitle>
            </CardHeader>
            <CardContent>
              {!pages.length ? (
                <p className="text-sm text-muted-foreground">No pages found.</p>
              ) : (
                <ul className="space-y-2">
                  {pages.map((p) => (
                    <li key={p.id} className="flex items-center justify-between border rounded-md px-3 py-2">
                      <span className="text-sm font-medium">
                        {p.name ?? p.pageId}
                        {p.isSelected && (
                          <span className="ml-2 text-xs text-[#1877F2]">Selected</span>
                        )}
                      </span>
                      {!p.isSelected && (
                        <Button size="sm" variant="ghost" onClick={() => selectPage.mutate(p.id)}>
                          Use for ads
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Instagram Business</CardTitle>
            </CardHeader>
            <CardContent>
              {!instagram.length ? (
                <p className="text-sm text-muted-foreground">
                  Link Instagram to a Page in Meta Business Settings, then refresh assets.
                </p>
              ) : (
                <ul className="space-y-2">
                  {instagram.map((ig) => (
                    <li key={ig.id} className="text-sm border rounded-md px-3 py-2">
                      @{ig.username ?? ig.instagramId}
                      {ig.isSelected && (
                        <span className="ml-2 text-xs text-[#1877F2]">Selected</span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
