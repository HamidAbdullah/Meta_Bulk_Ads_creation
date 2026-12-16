'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Check, Building2, ShieldAlert } from 'lucide-react';
import { api } from '@/lib/api';
import { useAuthStore } from '@/stores/auth-store';
import { useMetaStore } from '@/stores/meta-store';
import { isMetaAccountDbId } from '@/lib/meta-account-id';
import { queryKeys } from '@/lib/query-keys';
import { isFirebaseConfigured } from '@/lib/firebase/config';
import { signInWithFacebookPopup } from '@/lib/firebase/facebook-auth';
import { authenticateWithBackend } from '@/lib/auth/facebook-session';
import { toast } from '@/components/ui/sonner';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';

export interface AdAccountOption {
  id: string;
  metaAccountId: string;
  accountName: string | null;
  isSelected?: boolean;
}

interface AdAccountSelectorProps {
  accounts: AdAccountOption[];
  userMessage?: { code?: string; title: string; message: string; fix?: string };
  onSelected?: () => void;
  className?: string;
}

/**
 * Per-user ad account picker — never uses a global/hardcoded account.
 * Shows a reconnect button when permissions are missing (PERMISSION_MISSING).
 */
export function AdAccountSelector({
  accounts,
  userMessage,
  onSelected,
  className,
}: AdAccountSelectorProps) {
  const token = useAuthStore((s) => s.accessToken);
  const setAuth = useAuthStore((s) => s.setAuth);
  const setSelected = useMetaStore((s) => s.setFilterAccountId);
  const qc = useQueryClient();

  // Re-consent flow — forces a new permission dialog so the user can grant
  // ads_management and any other missing scopes
  const reconnect = useMutation({
    mutationFn: async () => {
      if (!isFirebaseConfigured()) throw new Error('Firebase is not configured');
      const fb = await signInWithFacebookPopup(true, {
        clearExistingSession: true,
        businessAuthorization: true,
      });
      return authenticateWithBackend(fb, token);
    },
    onSuccess: (session) => {
      if ('accessToken' in session) {
        setAuth({
          accessToken: session.accessToken,
          refreshToken: session.refreshToken,
          user: session.user,
          facebook: session.facebook
            ? {
                id: session.facebook.id,
                name: session.facebook.name,
                email: session.facebook.email,
                pictureUrl: session.facebook.pictureUrl,
              }
            : null,
        });
      }
      toast.success('Permissions updated — ad accounts re-synced');
      qc.invalidateQueries();
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : 'Reconnect failed');
    },
  });

  const selectMutation = useMutation({
    mutationFn: (metaAccountDbId: string) => {
      if (!isMetaAccountDbId(metaAccountDbId)) {
        return Promise.reject(
          new Error(`Invalid account id "${metaAccountDbId}" — expected database UUID`),
        );
      }
      return api.post('/meta/select-account', { metaAccountId: metaAccountDbId }, token);
    },
    onSuccess: (_res, metaAccountDbId) => {
      setSelected(metaAccountDbId);
      qc.invalidateQueries({ queryKey: queryKeys.metaAccounts() });
      qc.invalidateQueries({ queryKey: queryKeys.metaStatus() });
      qc.invalidateQueries({ queryKey: ['meta-pages'] });
      qc.invalidateQueries({ queryKey: ['meta-instagram'] });
      qc.invalidateQueries({ queryKey: ['meta-validate-launch-assets'] });
      onSelected?.();
    },
  });

  const isPermissionError = userMessage?.code === 'PERMISSION_MISSING';

  if (!accounts.length) {
    return (
      <div
        className={cn(
          'rounded-lg border p-4 text-sm',
          isPermissionError
            ? 'border-red-200 bg-red-50 dark:border-red-900/40 dark:bg-red-950/20'
            : 'border-amber-200 bg-amber-50 dark:border-amber-900/40 dark:bg-amber-950/20',
          className,
        )}
      >
        <p
          className={cn(
            'font-medium flex items-center gap-2',
            isPermissionError ? 'text-red-900 dark:text-red-200' : 'text-amber-900 dark:text-amber-200',
          )}
        >
          {isPermissionError && <ShieldAlert className="h-4 w-4 shrink-0" />}
          {userMessage?.title ?? 'No ad accounts found'}
        </p>
        <p
          className={cn(
            'mt-1',
            isPermissionError ? 'text-red-800 dark:text-red-300' : 'text-amber-800 dark:text-amber-300',
          )}
        >
          {userMessage?.message ??
            'This Facebook user has no ad accounts visible to the app. Assign access in Meta Business Manager or reconnect with a token that has ads_read.'}
        </p>
        {userMessage?.fix && (
          <p
            className={cn(
              'mt-2 text-xs',
              isPermissionError ? 'text-red-700 dark:text-red-400' : 'text-amber-700 dark:text-amber-400',
            )}
          >
            {userMessage.fix}
          </p>
        )}
        {isPermissionError && isFirebaseConfigured() && (
          <Button
            type="button"
            size="sm"
            className="mt-3 bg-[#1877F2] hover:bg-[#166fe0] text-white"
            onClick={() => reconnect.mutate()}
            disabled={reconnect.isPending}
          >
            {reconnect.isPending ? 'Reconnecting…' : 'Reconnect Facebook & grant permissions'}
          </Button>
        )}
      </div>
    );
  }

  const selectedId = accounts.find((a) => a.isSelected)?.id ?? accounts[0]?.id;

  return (
    <div className={cn('space-y-3', className)}>
      <div>
        <h3 className="text-sm font-semibold flex items-center gap-2">
          <Building2 className="h-4 w-4" />
          Connected ad accounts
        </h3>
        <p className="text-xs text-muted-foreground mt-1">
          Live from Meta — only ad accounts your Facebook login can access right now.
        </p>
      </div>
      <ul className="space-y-2">
        {accounts.map((account) => {
          const isActive = account.id === selectedId;
          return (
            <li key={account.id}>
              <button
                type="button"
                onClick={() => selectMutation.mutate(account.id)}
                disabled={selectMutation.isPending}
                className={cn(
                  'w-full flex items-center justify-between rounded-lg border px-4 py-3 text-left text-sm transition-colors',
                  isActive
                    ? 'border-primary bg-primary/5 ring-1 ring-primary/20'
                    : 'border-border hover:bg-muted/50',
                )}
              >
                <span>
                  <span className="font-medium block">
                    {account.accountName ?? `Ad account ${account.metaAccountId}`}
                  </span>
                  <span className="text-xs text-muted-foreground">act_{account.metaAccountId}</span>
                </span>
                {isActive && <Check className="h-5 w-5 text-primary shrink-0" />}
              </button>
            </li>
          );
        })}
      </ul>
      {accounts.length > 1 && !accounts.some((a) => a.isSelected) && (
        <Button
          type="button"
          size="sm"
          onClick={() => selectMutation.mutate(accounts[0].id)}
          disabled={selectMutation.isPending}
        >
          Use {accounts[0].accountName ?? 'first account'}
        </Button>
      )}
    </div>
  );
}
