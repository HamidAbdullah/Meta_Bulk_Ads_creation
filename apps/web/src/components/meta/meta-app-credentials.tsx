'use client';

import { useEffect, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api, ApiError } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

interface MetaAppCredentialsProps {
  authToken: string | null;
  onMessage: (msg: string, isError?: boolean) => void;
}

export function MetaAppCredentials({ authToken, onMessage }: MetaAppCredentialsProps) {
  const qc = useQueryClient();
  const [metaAppId, setMetaAppId] = useState('');
  const [metaAppSecret, setMetaAppSecret] = useState('');

  const { data: settings } = useQuery({
    queryKey: ['meta-app-settings'],
    queryFn: () =>
      api.get<{
        metaAppId: string | null;
        hasUserCredentials: boolean;
        hasSecret: boolean;
        source: 'user' | 'environment' | 'none';
        firebaseNote: string;
      }>('/meta/app-settings', authToken),
    enabled: Boolean(authToken),
  });

  useEffect(() => {
    if (settings?.metaAppId) setMetaAppId(settings.metaAppId);
  }, [settings?.metaAppId]);

  const save = useMutation({
    mutationFn: () =>
      api.post(
        '/meta/app-settings',
        {
          metaAppId: metaAppId.trim(),
          ...(metaAppSecret.trim() ? { metaAppSecret: metaAppSecret.trim() } : {}),
        },
        authToken,
      ),
    onSuccess: () => {
      setMetaAppSecret('');
      onMessage('Meta App ID and Secret saved. Use Connect token or Facebook login (HTTPS) to sync ad accounts.');
      qc.invalidateQueries({ queryKey: ['meta-app-settings'] });
    },
    onError: (err) => {
      onMessage(err instanceof ApiError ? err.message : 'Failed to save Meta app credentials', true);
    },
  });

  const sourceLabel =
    settings?.source === 'user'
      ? 'Using your saved credentials'
      : settings?.source === 'environment'
        ? 'Using server .env credentials'
        : 'Not configured';

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-lg">Meta app credentials</CardTitle>
        <p className="text-sm text-muted-foreground font-normal">
          Add your Meta Developer App ID and App Secret to list ad accounts, pages, and Instagram via
          access token. {sourceLabel}.
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="meta-app-id">App ID</Label>
          <Input
            id="meta-app-id"
            value={metaAppId}
            onChange={(e) => setMetaAppId(e.target.value)}
            placeholder="1474511987202085"
            disabled={save.isPending}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="meta-app-secret">App Secret</Label>
          <Input
            id="meta-app-secret"
            type="password"
            value={metaAppSecret}
            onChange={(e) => setMetaAppSecret(e.target.value)}
            placeholder={settings?.hasSecret ? '•••••••• (leave blank to keep)' : 'Required on first save'}
            disabled={save.isPending}
            autoComplete="off"
          />
        </div>
        <Button
          type="button"
          onClick={() => save.mutate()}
          disabled={save.isPending || !metaAppId.trim() || (!settings?.hasSecret && !metaAppSecret.trim())}
        >
          {save.isPending ? 'Saving…' : 'Save credentials'}
        </Button>
        <p className="text-xs text-muted-foreground">{settings?.firebaseNote}</p>
      </CardContent>
    </Card>
  );
}
