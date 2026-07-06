'use client';

import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { META_LOGIN_REQUIRED_SCOPES } from '@bulk-ads/shared';
import { api, ApiError } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

interface ManualTokenConnectProps {
  authToken: string | null;
  onMessage: (msg: string, isError?: boolean) => void;
  disabled?: boolean;
}

type MetaConnectErrorDetails = {
  fix?: string;
  fbtrace_id?: string;
  missingScopes?: string[];
  causeCode?: string;
  tokenExpiresAt?: string | null;
  dataAccessExpiresAt?: string | null;
};

function asMetaConnectDetails(value: unknown): MetaConnectErrorDetails {
  return typeof value === 'object' && value !== null ? (value as MetaConnectErrorDetails) : {};
}

function formatMetaConnectError(err: unknown): string {
  if (!(err instanceof ApiError)) return 'Failed to connect with token';

  const details = asMetaConnectDetails(err.details);
  const missingScopes = details.missingScopes?.length
    ? ` Missing scopes: ${details.missingScopes.join(', ')}.`
    : '';
  const trace = details.fbtrace_id ? ` Meta trace: ${details.fbtrace_id}.` : '';
  const cause = details.causeCode ? ` (${details.causeCode})` : '';

  switch (err.code) {
    case 'TOKEN_EXPIRED':
      return `Access token expired. Generate a new Meta user access token and connect again.${trace}`;
    case 'TOKEN_INVALID':
      return `Meta rejected this access token. Generate a new token for the configured Meta app and connect again.${trace}`;
    case 'DATA_ACCESS_EXPIRED':
      return `Meta data access has expired. Reauthorize the app and generate a new access token.${trace}`;
    case 'APP_CREDENTIALS_MISMATCH':
      return `This token belongs to a different Meta app. Use a token generated for the configured Meta App ID.${trace}`;
    case 'META_APP_CREDENTIALS_REQUIRED':
      return 'Meta App ID and App Secret are required before validating an access token.';
    case 'PERMISSION_MISSING':
      return `Required Meta permissions are missing.${missingScopes}${details.fix ? ` ${details.fix}` : ''}${trace}`;
    case 'NO_AD_ACCOUNTS':
      return `No ad accounts were found for this token.${details.fix ? ` ${details.fix}` : ''}${trace}`;
    case 'ACCOUNT_NOT_AUTHORIZED':
      return `The requested ad account is not available to this token.${trace}`;
    case 'META_RATE_LIMITED':
      return `Meta rate limit reached. Wait a few minutes and retry.${trace}`;
    case 'META_TIMEOUT':
      return `Meta did not respond before the request timed out${cause}. Retry in a moment.`;
    case 'META_NETWORK_ERROR':
      return `Could not reach Meta Graph API${cause}. Check network, DNS, proxy, or SSL settings and retry.`;
    case 'META_GRAPH_UNAVAILABLE':
      return `Meta Graph API is temporarily unavailable. Retry in a moment.${trace}`;
    default:
      return err.message;
  }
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
      onMessage(formatMetaConnectError(err), true);
    },
  });

  return (
    <div className="space-y-4">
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
        {connect.isPending ? 'Validating token…' : 'Validate & connect'}
      </Button>
      <p className="text-xs text-muted-foreground">
        Paste a token from{' '}
        <a
          href="https://developers.facebook.com/tools/explorer/"
          target="_blank"
          rel="noopener noreferrer"
          className="text-[#1877F2] underline"
        >
          Graph API Explorer
        </a>
        . Required scopes: {META_LOGIN_REQUIRED_SCOPES.join(', ')}.
      </p>
    </div>
  );
}
