'use client';

import { useCallback, useEffect, useRef } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { isMetaAccountDbId } from '@/lib/meta-account-id';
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
  const syncedLegacy = useRef<string | null>(null);

  const { data: accounts = [], isLoading: accountsLoading } = useMetaAccounts();

  useEffect(() => {
    if (accountsLoading || !filterAccountId) return;

    const byId = accounts.find((a) => a.id === filterAccountId);
    if (byId) return;

    // Legacy persisted values used accountName (e.g. "Snapcart") instead of DB UUID.
    const legacyKey = filterAccountId;
    if (!isMetaAccountDbId(legacyKey)) {
      const legacy = accounts.find(
        (a) =>
          a.accountName?.toLowerCase() === legacyKey.toLowerCase() ||
          a.metaAccountId === legacyKey,
      );
      if (legacy) {
        setFilterAccountId(legacy.id);
        if (token && syncedLegacy.current !== legacy.id) {
          syncedLegacy.current = legacy.id;
          void api
            .post('/meta/select-account', { metaAccountId: legacy.id }, token)
            .catch(() => {
              /* non-fatal — filter still works client-side */
            });
        }
        return;
      }
    }

    setFilterAccountId(null);
  }, [accounts, accountsLoading, filterAccountId, setFilterAccountId, token]);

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
      if (!isMetaAccountDbId(value)) {
        throw new Error(
          `Invalid ad account id "${value}". Expected database UUID from GET /meta/accounts.`,
        );
      }
      setFilterAccountId(value);
      await api.post('/meta/select-account', { metaAccountId: value }, token);
    },
    onSuccess: () => {
      invalidateAccountScoped();
      qc.invalidateQueries({ queryKey: queryKeys.metaAccounts() });
      qc.invalidateQueries({ queryKey: queryKeys.metaStatus() });
      qc.invalidateQueries({ queryKey: ['meta-pages'] });
      qc.invalidateQueries({ queryKey: ['meta-instagram'] });
      qc.invalidateQueries({ queryKey: ['meta-validate-launch-assets'] });
    },
  });

  return {
    filterAccountId: isMetaAccountDbId(filterAccountId) ? filterAccountId : null,
    filterLabel,
    accounts,
    accountsLoading,
    activeAccount,
    selectFilter,
    invalidateAccountScoped,
  };
}
