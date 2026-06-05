'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Check, Building2 } from 'lucide-react';
import { api } from '@/lib/api';
import { useAuthStore } from '@/stores/auth-store';
import { useMetaStore } from '@/stores/meta-store';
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
  userMessage?: { title: string; message: string; fix?: string };
  onSelected?: () => void;
  className?: string;
}

/**
 * Per-user ad account picker — never uses a global/hardcoded account.
 */
export function AdAccountSelector({
  accounts,
  userMessage,
  onSelected,
  className,
}: AdAccountSelectorProps) {
  const token = useAuthStore((s) => s.accessToken);
  const setSelected = useMetaStore((s) => s.setSelectedAccountId);
  const qc = useQueryClient();

  const selectMutation = useMutation({
    mutationFn: (metaAccountDbId: string) =>
      api.post('/meta/select-account', { metaAccountId: metaAccountDbId }, token),
    onSuccess: (_res, metaAccountDbId) => {
      setSelected(metaAccountDbId);
      qc.invalidateQueries({ queryKey: ['meta-accounts'] });
      qc.invalidateQueries({ queryKey: ['meta-status'] });
      onSelected?.();
    },
  });

  if (!accounts.length) {
    return (
      <div className={cn('rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm', className)}>
        <p className="font-medium text-amber-900">
          {userMessage?.title ?? 'No ad accounts found'}
        </p>
        <p className="mt-1 text-amber-800">
          {userMessage?.message ??
            'This Facebook user has no ad accounts visible to the app. Assign access in Meta Business Manager or reconnect with a token that has ads_read.'}
        </p>
        {userMessage?.fix && (
          <p className="mt-2 text-xs text-amber-700">{userMessage.fix}</p>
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
          Select which ad account to use for campaigns and bulk uploads. Only your accounts are shown.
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
