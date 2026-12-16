'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { useAuthStore } from '@/stores/auth-store';
import { queryKeys } from '@/lib/query-keys';

async function syncCampaignsForAccounts(
  accountIds: string[],
  token: string | null,
): Promise<void> {
  for (const id of accountIds) {
    await api.post(`/meta/accounts/${id}/sync-campaigns`, undefined, token);
  }
}

export function useSyncCampaigns(metaAccountId: string | null, allAccountIds: string[] = []) {
  const token = useAuthStore((s) => s.accessToken);
  const qc = useQueryClient();

  return useMutation({
    mutationFn: async (accountId?: string | string[]) => {
      if (Array.isArray(accountId) && accountId.length) {
        await syncCampaignsForAccounts(accountId, token);
        return;
      }
      const single = typeof accountId === 'string' ? accountId : metaAccountId;
      if (single) {
        await api.post(`/meta/accounts/${single}/sync-campaigns`, undefined, token);
        return;
      }
      const targets = allAccountIds.length ? allAccountIds : [];
      if (!targets.length) throw new Error('Connect Meta and sync ad accounts first');
      await syncCampaignsForAccounts(targets, token);
    },
    onSuccess: (_data, accountId) => {
      const ids = Array.isArray(accountId)
        ? accountId
        : typeof accountId === 'string'
          ? [accountId]
          : metaAccountId
            ? [metaAccountId]
            : allAccountIds;
      for (const id of ids) {
        void qc.invalidateQueries({ queryKey: queryKeys.metaAccountCampaigns(id) });
      }
      void qc.invalidateQueries({ queryKey: ['campaigns'] });
    },
  });
}
