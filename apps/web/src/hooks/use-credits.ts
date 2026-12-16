'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { CreditSummaryResponse, CreditWalletSummary } from '@bulk-ads/shared';
import { useAuthStore } from '@/stores/auth-store';
import { api } from '@/lib/api';

export const creditsQueryKey = ['billing-credits-summary'] as const;
export const creditsWalletKey = ['billing-credits'] as const;

export function useCreditsSummary(options?: { refetchInterval?: number }) {
  const token = useAuthStore((s) => s.accessToken);
  return useQuery({
    queryKey: creditsQueryKey,
    enabled: Boolean(token),
    staleTime: 30_000,
    refetchInterval: options?.refetchInterval ?? 60_000,
    queryFn: () => api.get<CreditSummaryResponse>('/billing/credits/summary', token!),
  });
}

export function useCreditsWallet() {
  const token = useAuthStore((s) => s.accessToken);
  return useQuery({
    queryKey: creditsWalletKey,
    enabled: Boolean(token),
    staleTime: 15_000,
    queryFn: () => api.get<CreditWalletSummary>('/billing/credits', token!),
  });
}

export function useInvalidateCredits() {
  const qc = useQueryClient();
  return () => {
    void qc.invalidateQueries({ queryKey: creditsQueryKey });
    void qc.invalidateQueries({ queryKey: creditsWalletKey });
    void qc.invalidateQueries({ queryKey: ['billing-subscription'] });
  };
}

export function formatCredits(n: number | null | undefined) {
  return (n ?? 0).toLocaleString();
}
