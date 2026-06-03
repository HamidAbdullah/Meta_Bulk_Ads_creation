'use client';

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { ChevronDown, AlertCircle } from 'lucide-react';
import { api } from '@/lib/api';
import { useAuthStore } from '@/stores/auth-store';
import { useMetaStore } from '@/stores/meta-store';
import { cn } from '@/lib/utils';

export function MetaAccountSwitcher({ className }: { className?: string }) {
  const token = useAuthStore((s) => s.accessToken);
  const setSelected = useMetaStore((s) => s.setSelectedAccountId);
  const qc = useQueryClient();

  const { data: status } = useQuery({
    queryKey: ['meta-status'],
    queryFn: () =>
      api.get<{
        needsReconnect?: boolean;
        connection?: { facebook?: { name?: string; needsReconnect?: boolean } };
      }>('/meta/status', token),
    enabled: Boolean(token),
  });

  const { data: accounts = [] } = useQuery({
    queryKey: ['meta-accounts'],
    queryFn: () =>
      api.get<
        Array<{
          id: string;
          accountName: string | null;
          metaAccountId: string;
          isSelected?: boolean;
        }>
      >('/meta/accounts', token),
    enabled: Boolean(token),
  });

  const selectMutation = useMutation({
    mutationFn: (metaAccountId: string) =>
      api.post('/meta/select-account', { metaAccountId }, token),
    onSuccess: (_res, metaAccountId) => {
      setSelected(metaAccountId);
      qc.invalidateQueries({ queryKey: ['meta-accounts'] });
      qc.invalidateQueries({ queryKey: ['meta-status'] });
      qc.invalidateQueries({ queryKey: ['campaigns'] });
    },
  });

  const selected = accounts.find((a) => a.isSelected) ?? accounts[0];
  if (!accounts.length) return null;

  return (
    <div className={cn('flex items-center gap-2', className)}>
      {status?.needsReconnect && (
        <a
          href="/connect-meta"
          className="flex items-center gap-1 text-xs text-amber-600 dark:text-amber-400 hover:underline"
          title="Reconnect Facebook"
        >
          <AlertCircle className="h-3.5 w-3.5" />
          Reconnect
        </a>
      )}
      <label className="sr-only">Selected ad account</label>
      <div className="relative">
        <select
          className="appearance-none rounded-lg border border-border bg-background pl-3 pr-8 py-1.5 text-sm font-medium max-w-[200px] truncate"
          value={selected?.id ?? ''}
          onChange={(e) => selectMutation.mutate(e.target.value)}
          disabled={selectMutation.isPending}
        >
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.accountName ?? `Account ${a.metaAccountId}`}
            </option>
          ))}
        </select>
        <ChevronDown className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
      </div>
    </div>
  );
}
