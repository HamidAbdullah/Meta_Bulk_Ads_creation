'use client';

import { useCallback, useEffect } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { useAuthStore } from '@/stores/auth-store';
import { useMetaStore } from '@/stores/meta-store';
import { queryKeys } from '@/lib/query-keys';

export type MetaAccountRow = {
  id: string;
  accountName: string | null;
  metaAccountId: string;
  isSelected?: boolean;
};

export function useMetaAccounts() {
  const token = useAuthStore((s) => s.accessToken);
  return useQuery({
    queryKey: queryKeys.metaAccounts(),
    queryFn: () => api.get<MetaAccountRow[]>('/meta/accounts', token),
    enabled: Boolean(token),
    staleTime: 0,
    gcTime: 60_000,
  });
}

export function useAccountFilter() {
  const token = useAuthStore((s) => s.accessToken);
  const filterAccountId = useMetaStore((s) => s.filterAccountId);
  const setFilterAccountId = useMetaStore((s) => s.setFilterAccountId);
  const qc = useQueryClient();

  const { data: accounts = [], isLoading: accountsLoading } = useMetaAccounts();

  useEffect(() => {
    if (accountsLoading || !filterAccountId) return;
    if (!accounts.some((a) => a.id === filterAccountId)) {
      setFilterAccountId(null);
    }
  }, [accounts, accountsLoading, filterAccountId, setFilterAccountId]);

  const activeAccount = filterAccountId
    ? accounts.find((a) => a.id === filterAccountId)
    : null;

  const filterLabel =
    filterAccountId === null
      ? 'All accounts'
      : activeAccount?.accountName ?? `Account ${activeAccount?.metaAccountId ?? ''}`;

  const invalidateAccountScoped = useCallback(() => {
    qc.invalidateQueries({ queryKey: ['campaigns'] });
    qc.invalidateQueries({ queryKey: ['jobs'] });
    qc.invalidateQueries({ queryKey: ['creatives'] });
    qc.invalidateQueries({ queryKey: ['dashboard'] });
  }, [qc]);

  const selectFilter = useMutation({
    mutationFn: async (value: string) => {
      if (value === 'all') {
        setFilterAccountId(null);
        return;
      }
      setFilterAccountId(value);
      await api.post('/meta/select-account', { metaAccountId: value }, token);
    },
    onSuccess: () => {
      invalidateAccountScoped();
      qc.invalidateQueries({ queryKey: queryKeys.metaAccounts() });
      qc.invalidateQueries({ queryKey: queryKeys.metaStatus() });
    },
  });

  return {
    filterAccountId,
    filterLabel,
    accounts,
    accountsLoading,
    activeAccount,
    selectFilter,
    invalidateAccountScoped,
  };
}
