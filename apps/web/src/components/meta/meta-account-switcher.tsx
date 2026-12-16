'use client';

import { Building2, ChevronDown, Loader2, AlertCircle } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { useAuthStore } from '@/stores/auth-store';
import { useAccountFilter } from '@/hooks/use-account-filter';
import { isMetaAccountDbId } from '@/lib/meta-account-id';
import { queryKeys } from '@/lib/query-keys';
import { cn } from '@/lib/utils';

export function MetaAccountSwitcher({ className }: { className?: string }) {
  const token = useAuthStore((s) => s.accessToken);

  const { data: status } = useQuery({
    queryKey: queryKeys.metaStatus(),
    queryFn: () =>
      api.get<{ needsReconnect?: boolean }>('/meta/status', token),
    enabled: Boolean(token),
    staleTime: 60_000,
  });

  const {
    filterAccountId,
    filterLabel,
    accounts,
    accountsLoading,
    selectFilter,
  } = useAccountFilter();

  const selectableAccounts = accounts.filter((a) => isMetaAccountDbId(a.id));

  if (accountsLoading && !accounts.length) {
    return (
      <div className={cn('flex items-center gap-2 text-sm text-muted-foreground', className)}>
        <Loader2 className="h-4 w-4 animate-spin" />
        Loading accounts…
      </div>
    );
  }

  if (!selectableAccounts.length) return null;

  return (
    <div className={cn('flex items-center gap-2', className)}>
      {status?.needsReconnect && (
        <a
          href="/meta-assets"
          className="flex items-center gap-1 text-xs text-amber-600 dark:text-amber-400 hover:underline shrink-0"
          title="Reconnect Facebook"
        >
          <AlertCircle className="h-3.5 w-3.5" />
          Reconnect
        </a>
      )}
      <div className="flex items-center gap-2 rounded-xl border border-border/60 bg-card/80 backdrop-blur px-3 py-1.5 shadow-sm transition-shadow hover:shadow-md">
        <Building2 className="h-4 w-4 text-[#1877F2] shrink-0" />
        <label htmlFor="meta-account-filter" className="sr-only">Filter by ad account</label>
        <div className="relative min-w-[140px] max-w-[220px]">
          <select id="meta-account-filter"
            className="appearance-none w-full bg-transparent pr-7 text-sm font-medium truncate cursor-pointer focus:outline-none disabled:opacity-60"
            value={filterAccountId ?? 'all'}
            onChange={(e) => selectFilter.mutate(e.target.value)}
            disabled={selectFilter.isPending}
            title={filterLabel}
          >
            <option value="all">All accounts</option>
            {selectableAccounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.accountName ?? `Account ${a.metaAccountId}`}
              </option>
            ))}
          </select>
          {selectFilter.isPending ? (
            <Loader2 className="pointer-events-none absolute right-0 top-1/2 -translate-y-1/2 h-4 w-4 animate-spin text-muted-foreground" />
          ) : (
            <ChevronDown className="pointer-events-none absolute right-0 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          )}
        </div>
      </div>
    </div>
  );
}
