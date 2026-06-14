'use client';

import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { queryKeys, withMetaAccountParam } from '@/lib/query-keys';
import type {
  BriefingResponse,
  GrowthHubResponse,
  AudienceResponse,
  CreativeIntelligenceResponse,
  DatePreset,
} from '@/lib/intelligence-types';

const STALE_BRIEFING = 5 * 60_000;
const STALE_INTELLIGENCE = 3 * 60_000;

export function useBriefingQuery(token: string | null, accountId: string | null, datePreset: DatePreset) {
  return useQuery({
    queryKey: queryKeys.briefing(accountId, datePreset),
    queryFn: () =>
      api.get<BriefingResponse>(
        withMetaAccountParam('/intelligence/briefing', accountId, { datePreset }),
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
  datePreset: DatePreset,
  enabled = true,
) {
  return useQuery({
    queryKey: queryKeys.growthHub(accountId, datePreset),
    queryFn: () =>
      api.get<GrowthHubResponse>(
        withMetaAccountParam('/intelligence/growth', accountId, { datePreset }),
        token,
      ),
    enabled: Boolean(token) && enabled,
    staleTime: STALE_INTELLIGENCE,
    gcTime: 15 * 60_000,
  });
}

export function useAudienceQuery(token: string | null, accountId: string | null, datePreset: DatePreset) {
  return useQuery({
    queryKey: queryKeys.audienceIntel(accountId, datePreset),
    queryFn: () =>
      api.get<AudienceResponse>(
        withMetaAccountParam('/intelligence/audience', accountId, { datePreset }),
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
  datePreset: DatePreset,
) {
  return useQuery({
    queryKey: queryKeys.creativeIntel(accountId, datePreset),
    queryFn: () =>
      api.get<CreativeIntelligenceResponse>(
        withMetaAccountParam('/intelligence/creatives', accountId, { datePreset }),
        token,
      ),
    enabled: Boolean(token),
    staleTime: STALE_INTELLIGENCE,
    gcTime: 15 * 60_000,
  });
}
