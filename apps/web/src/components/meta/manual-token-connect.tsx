'use client';

import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

interface ManualTokenConnectProps {
  authToken: string | null;
  onMessage: (msg: string, isError?: boolean) => void;
  disabled?: boolean;
}

export function ManualTokenConnect({ authToken, onMessage, disabled }: ManualTokenConnectProps) {
  const qc = useQueryClient();
  const [accessToken, setAccessToken] = useState('');
  const [adAccountId, setAdAccountId] = useState('');
  const [showToken, setShowToken] = useState(false);

  const connect = useMutation({
    mutationFn: () =>
      api.post<{
        connected: number;
        facebook: { name: string | null; facebookUserId: string };
      }>(
        '/meta/connect-token',
        {
          accessToken: accessToken.trim(),
          ...(adAccountId.trim() ? { adAccountId: adAccountId.trim() } : {}),
        },
        authToken,
      ),
    onSuccess: (data) => {
      setAccessToken('');
      setAdAccountId('');
      onMessage(
        `Connected ${data.connected} ad account(s) for ${data.facebook.name ?? data.facebook.facebookUserId}.`,
      );
      qc.invalidateQueries({ queryKey: ['meta-status'] });
      qc.invalidateQueries({ queryKey: ['meta-accounts'] });
      qc.invalidateQueries({ queryKey: ['meta-pages'] });
      qc.invalidateQueries({ queryKey: ['meta-instagram'] });
      qc.invalidateQueries({ queryKey: ['meta-facebook-accounts'] });
    },
    onError: (err) => {
      onMessage(err instanceof ApiError ? err.message : 'Failed to connect with token', true);
    },
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Connect with access token</CardTitle>
        <p className="text-sm text-muted-foreground font-normal">
          Paste a User access token from{' '}
          <a
            href="https://developers.facebook.com/tools/explorer/"
            target="_blank"
            rel="noopener noreferrer"
            className="text-[#1877F2] underline"
          >
            Graph API Explorer
          </a>{' '}
          or Business Manager to access another Meta user&apos;s ad accounts.
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="meta-access-token">User access token</Label>
          <textarea
            id="meta-access-token"
            rows={3}
            value={accessToken}
            onChange={(e) => setAccessToken(e.target.value)}
            placeholder="EAAxxxx…"
            disabled={disabled || connect.isPending}
            className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm font-mono ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            spellCheck={false}
            autoComplete="off"
            {...(showToken ? {} : ({ 'data-1p-ignore': true } as object))}
          />
          <button
            type="button"
            className="text-xs text-muted-foreground underline"
            onClick={() => setShowToken((v) => !v)}
          >
            {showToken ? 'Hide token' : 'Show token'}
          </button>
        </div>
        <div className="space-y-2">
          <Label htmlFor="meta-ad-account-id">Ad account ID (optional)</Label>
          <Input
            id="meta-ad-account-id"
            value={adAccountId}
            onChange={(e) => setAdAccountId(e.target.value)}
            placeholder="1462216915647908"
            disabled={disabled || connect.isPending}
          />
          <p className="text-xs text-muted-foreground">
            Numeric ID only — limits sync to one ad account if the token has access to many.
          </p>
        </div>
        <Button
          type="button"
          onClick={() => connect.mutate()}
          disabled={disabled || connect.isPending || accessToken.trim().length < 20}
        >
          {connect.isPending ? 'Validating token…' : 'Connect token'}
        </Button>
        <p className="text-xs text-muted-foreground">
          Required token permissions: <code className="text-xs">ads_read</code> or{' '}
          <code className="text-xs">ads_management</code>, plus <code className="text-xs">pages_show_list</code>{' '}
          for pages/Instagram.
        </p>
      </CardContent>
    </Card>
  );
}
