'use client';

import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { queryKeys, withMetaAccountParam } from '@/lib/query-keys';
import type {
  BriefingResponse,
  GrowthHubResponse,
  AudienceResponse,
  CreativeIntelligenceResponse,
  DateFilterValue,
} from '@/lib/intelligence-types';
import { toDateFilterQuery } from '@/lib/intelligence-types';

const STALE_BRIEFING = 5 * 60_000;
const STALE_INTELLIGENCE = 3 * 60_000;

function dateFilterKey(filter: DateFilterValue): string {
  return filter.mode === 'custom' ? `custom:${filter.since}:${filter.until}` : filter.preset;
}

export function useBriefingQuery(
  token: string | null,
  accountId: string | null,
  dateFilter: DateFilterValue,
) {
  const key = dateFilterKey(dateFilter);
  return useQuery({
    queryKey: queryKeys.briefing(accountId, key),
    queryFn: () =>
      api.get<BriefingResponse>(
        withMetaAccountParam('/intelligence/briefing', accountId, toDateFilterQuery(dateFilter)),
        token,
      ),
    enabled: Boolean(token),
    staleTime: STALE_BRIEFING,
    gcTime: 15 * 60_000,
  });
}

export function useGrowthHubQuery(
  token: string | null,
  accountId: string | null,
  dateFilter: DateFilterValue,
  enabled = true,
) {
  const key = dateFilterKey(dateFilter);
  return useQuery({
    queryKey: queryKeys.growthHub(accountId, key),
    queryFn: () =>
      api.get<GrowthHubResponse>(
        withMetaAccountParam('/intelligence/growth', accountId, toDateFilterQuery(dateFilter)),
        token,
      ),
    enabled: Boolean(token) && enabled,
    staleTime: STALE_INTELLIGENCE,
    gcTime: 15 * 60_000,
  });
}

export function useAudienceQuery(
  token: string | null,
  accountId: string | null,
  dateFilter: DateFilterValue,
) {
  const key = dateFilterKey(dateFilter);
  return useQuery({
    queryKey: queryKeys.audienceIntel(accountId, key),
    queryFn: () =>
      api.get<AudienceResponse>(
        withMetaAccountParam('/intelligence/audience', accountId, toDateFilterQuery(dateFilter)),
        token,
      ),
    enabled: Boolean(token),
    staleTime: STALE_INTELLIGENCE,
    gcTime: 15 * 60_000,
  });
}

export function useCreativeIntelQuery(
  token: string | null,
  accountId: string | null,
  dateFilter: DateFilterValue,
) {
  const key = dateFilterKey(dateFilter);
  return useQuery({
    queryKey: queryKeys.creativeIntel(accountId, key),
    queryFn: () =>
      api.get<CreativeIntelligenceResponse>(
        withMetaAccountParam('/intelligence/creatives', accountId, toDateFilterQuery(dateFilter)),
        token,
      ),
    enabled: Boolean(token),
    staleTime: STALE_INTELLIGENCE,
    gcTime: 15 * 60_000,
  });
}
